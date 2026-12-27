import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Rig, ridesFarHalf } from '../core/Rig.js';
import { Assembly, computeStats, boxOf, faceAnchor, alignYToFace, traitOf } from '../core/Assembly.js';
import {
  isTemper, jointFor, placeOf, setTemper, temperOf, TEMPER_DEFAULT,
} from '../core/Temper.js';
import { Animator } from '../anim/Animator.js';
import { SHAPE_DEFAULT, SHAPES } from '../core/Shapes.js';
import { makeSky, EDITOR_SKY } from '../game/Sky.js';
import { sheetFor } from '../core/Armour.js';
import {
  lineCells, fillRegion, smooth as smoothCells, flatten as flattenCells,
  drill as drillThrough, solidShare, resetToShape,
} from './Sculpt.js';
import {
  SIZE_STEP, SIZE_MAX, EQUIP, EQUIP_META, EQUIP_THICKNESS, EQUIP_SIZE_DEFAULT,
  FACE_NORMAL, FACE_AXIS, WEAPON_SLOTS, WEAPON_SAME_MAX, BUDGET, BUDGET_LABEL, BONE,
} from '../core/constants.js';
import { t } from '../ui/i18n.js';
import { copyParts, pasteParts } from './Clipboard.js';
import { reflect } from './Mirror.js';
import { partOf } from '../core/parts/index.js';
import {
  coloursOf, fitPart, goesLeft, handed, lieOf, lieOut, sizeFor,
} from '../core/parts/Fit.js';
import { Deck, GUIDE, GUIDE_PALE } from './Deck.js';

// ============================================================
//  Editor : place parts anywhere, drag them anywhere, carve them.
//
//    SELECT   pick (shift to add), then drag the gizmo. Multi-select moves
//             and rotates as one rigid group.
//    BLOCK /  click a surface to snap flush against it, or click empty
//    BONE*    space to drop the part free-floating on the work plane.
//    SCULPT   carve / add / paint at the build's voxel resolution, with the
//             camera still fully usable on the right mouse button.
// ============================================================

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _v = new THREE.Vector3();
/** The workbench does not tip over. */
const _level = new THREE.Quaternion();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
/** Separate from _m: _applyWorldTransform reuses _m, and the drag delta must
 *  survive the whole loop over the selection. */
const _delta = new THREE.Matrix4();
const _next = new THREE.Matrix4();
const _plane = new THREE.Plane();
const _box = new THREE.Box3();
const _box2 = new THREE.Box3();
const UP_VEC = new THREE.Vector3(0, 1, 0);

/**
 * How far the pointer may travel and still count as a click.
 *
 * The camera and the tools share the pointer, so "did you mean to press
 * here, or to look over there?" has to be answered by something. A few
 * pixels of slop covers the wobble in a real hand on a real mouse.
 */
const CLICK_SLOP = 4;

/** The same for a fingertip, which rolls as it comes off the glass. */
const TAP_SLOP = 12;

/** How long a finger is held before it is aiming and not tapping, ms. */
const HOLD_TO_AIM = 320;

/** A stroke shorter than this when a second finger lands was never meant, ms. */
const STROKE_SPARE = 260;

/** How high the free-placement plane can be lifted off the floor. */
const PLANE_MAX = 12;

/** The block the brush slider is calibrated against, in metres. */
const BRUSH_REFERENCE = 1;

export const TOOL = {
  SELECT: 'select',
  STAMP: 'stamp',
  EQUIP: 'equip',
  BLOCK: 'block',
  BONE_LEG: 'leg',
  BONE_ARM: 'arm',
  BONE_FACE: 'face',
  BONE_CUSTOM: 'custom',
  BONE_WEAPON: 'weapon',
  CARVE: 'carve',
  ADD: 'add',
  PAINT: 'paint',
};

const times = (usage, n) => Object.fromEntries(
  Object.entries(usage).map(([k, v]) => [k, v * n]),
);

/** One of these, made if it has to be. Dragging a size makes a new one a step. */
function kept(cache, key, make) {
  let geo = cache.get(key);
  if (geo) return geo;
  geo = make();
  cache.set(key, geo);
  if (cache.size > 40) {
    const [oldest, was] = cache.entries().next().value;
    was.dispose();
    cache.delete(oldest);
  }
  return geo;
}

/**
 * Everything solid under here in one piece, in the centred unit cube a ghost
 * is drawn in. `mid` and `size` are the box it stands in, and `wanted` is
 * asked about each part by id, when it is not all of them.
 */
function castOf(root, mid, size, wanted = () => true) {
  const position = [];
  const normal = [];
  const box = new THREE.Vector3(...size);
  const p = new THREE.Vector3();
  const upright = new THREE.Matrix3();
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    const at = o.isMesh && !o.material.transparent && wanted(o.userData.partId)
      && o.geometry.getAttribute('position');
    const facing = at && o.geometry.getAttribute('normal');
    if (!facing) return;
    upright.getNormalMatrix(o.matrixWorld);
    const order = o.geometry.index;
    for (let k = 0; k < (order ?? at).count; k++) {
      const i = order ? order.getX(k) : k;
      p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).sub(mid).divide(box);
      position.push(p.x, p.y, p.z);
      // It is stretched back to size when it is drawn, and a normal goes
      // the other way.
      p.fromBufferAttribute(facing, i).applyMatrix3(upright).normalize().multiply(box);
      normal.push(p.x, p.y, p.z);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return geo;
}

/**
 * Bright where a surface turns away and faint where it faces you.
 *
 * What is about to be placed was one flat tint, so a ball was a disc and a
 * cone was a triangle, and it was left to the outline to say which. A curve
 * has no outline to draw. This is the one it has from where you are standing.
 */
function rimmed(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTurned;\nvarying vec3 vToEye;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vTurned = normalMatrix * normal;
        vToEye = -mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTurned;\nvarying vec3 vToEye;')
      .replace('#include <opaque_fragment>', `
        float away = clamp(1.0 - abs(dot(normalize(vTurned), normalize(vToEye))), 0.0, 1.0);
        diffuseColor.a = min(1.0, diffuseColor.a * (0.45 + 4.0 * away * away * away));
        #include <opaque_fragment>`);
  };
  return material;
}

const SCULPT_TOOLS = new Set([TOOL.CARVE, TOOL.ADD, TOOL.PAINT]);
/** The finest grid a stroke is cut out of the plate in, live: 5 ms at 32. */
const LIVE_MOST = 32;
const PART_TOOLS = new Set([
  TOOL.BLOCK, TOOL.BONE_LEG, TOOL.BONE_ARM, TOOL.BONE_FACE, TOOL.BONE_CUSTOM,
  TOOL.BONE_WEAPON, TOOL.STAMP, TOOL.EQUIP,
]);
const BONE_TOOLS = new Set([
  TOOL.BONE_LEG, TOOL.BONE_ARM, TOOL.BONE_FACE, TOOL.BONE_CUSTOM, TOOL.BONE_WEAPON,
]);

export { SCULPT_TOOLS, PART_TOOLS, BONE_TOOLS };

/** Which axis-aligned face a local direction points along. */
function dominantFace(n) {
  const a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
  const axis = a.indexOf(Math.max(...a));
  const positive = [n.x, n.y, n.z][axis] >= 0;
  return axis * 2 + (positive ? 0 : 1);
}

/**
 * How many parts a Delete has to be taking before it asks.
 *
 * Under this it is a keystroke you meant; at or above it, it is a limb.
 * A confirmation on every single-block delete is one people learn to
 * dismiss without reading, which is worse than not having one.
 */
const DELETE_ASKS_ABOVE = 8;

export class EditorScene {
  constructor({ renderer, canvas, post = null }) {
    this.renderer = renderer;
    /** Shared with every other scene: one HDR target for the whole app. */
    this.post = post;
    this.canvas = canvas;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1219);
    /*
     * The bench keeps a closer near plane than the arena, deliberately.
     *
     * OrbitControls lets a builder push right up against a single block to
     * place something on its face, and `minDistance` is 1.2 — so the camera
     * really does get close here in a way it never does in a fight. 0.12
     * against 400 is still 3,333:1, a quarter of what 0.05 was spending.
     */
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.12, 400);
    this.camera.position.set(7, 5.2, 9);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 60;
    this.controls.target.set(0, 1.2, 0);

    this.tool = TOOL.SELECT;
    this.colorIndex = 2;
    /** Brush radius as a percentage of the block edge — resolution-independent. */
    this.brushPercent = 6;
    this.newBlockSize = [1, 1, 1];
    this.newBlockShape = SHAPE_DEFAULT;
    // Measured off the machines people actually build: legs run 1.0–1.6,
    // arms 0.9–1.1, and the old default of 3.0 was longer than any of them
    // — so every bone anybody placed had to be shortened before it was
    // useful, which is a default that is wrong by construction.
    //
    // `limit` is null until somebody sets it. A joint comes with the travel a
    // joint in that place wants: it was forty-five degrees for all of them,
    // on a hip that swings to forty-six.
    this.boneOpts = { length: 1.2, radius: 0.22, limit: null, invert: false };
    /** What sort of machine the next joint is for. See Temper.js. */
    this.temper = TEMPER_DEFAULT;

    /** @type {Set<string>} every selected part id. */
    this.selection = new Set();
    this.gizmoMode = 'translate';
    /** Whether the gizmo's arrows follow the world or the part. */
    this.gizmoSpace = 'world';
    this.snap = true;
    /** How coarse the placement grid is, in metres. */
    this.snapStep = SIZE_STEP;
    /** And how coarse the rotation gizmo is, in degrees. */
    this.turnStep = 15;
    /**
     * A plane that cuts the machine open, and the axis it cuts along.
     *
     * Everything past the first layer of armour was unreachable and, worse,
     * invisible: a block buried in the chest could not be seen at all, so
     * nobody could tell whether it was still in there carrying weight.
     */
    this.section = null;
    this.sectionAxis = 'z';
    /** The whole machine turned to glass, for the same reason. */
    this.seeThrough = false;
    /**
     * How far off the face a new part sits.
     *
     * Everything landed flush, which is right for a hull and wrong for a
     * row of fins or a gap somebody wants to see through — and there was no
     * way to ask for one short of placing it and nudging.
     */
    this.placeGap = 0;
    /**
     * A round brush rather than the square one.
     *
     * The ordinary brush measures the longest side, so every cut has hard
     * corners in it — a drilled hole or a curved recess was not available.
     */
    /*
     * Round by default.
     *
     * The square brush cuts cubes, so every carved edge had corners in it
     * and the first thing anybody did was turn this on. A default nobody
     * keeps is not a default.
     */
    this.brushRound = true;
    /** Which way symmetry mirrors: 0 = left/right, 1 = up/down, 2 = front/back. */
    this.sculptAxis = 0;
    /** Where the last dab landed, so a fast drag can be joined up. */
    this._lastDab = null;
    /** What the current stroke has changed, for the read-out. */
    this.strokeCells = 0;
    /**
     * A brush size per tool.
     *
     * Carving wants a big brush and painting a small one, so one shared
     * number meant re-setting the slider every time the tool changed.
     */
    this.brushFor = {};
    this.hoverVoxel = null;
    this.previewMotion = false;
    /** Circle lines are a building aid, so they are on while building. */
    this.showRingGuides = true;
    /** Plates whose gimmick the builder has stopped, by part id. */
    this.gimmickOff = new Set();
    /** A mount moved, so which parts a circle carries needs deciding again. */
    this._ringsStale = false;
    /**
     * Mirrored placement, ON by default.
     *
     * Nearly every machine anyone builds is symmetrical, so the default that
     * costs nothing is the one that puts the other arm on for you. Turning
     * it off is one click; noticing it exists after building half a machine
     * by hand is not.
     */
    this.symmetry = true;

    /**
     * What the workbench pretends is happening, so a bone can be tuned.
     *
     * On the bench the machine stands still with full hit points, full
     * energy and nothing in its hands, so every drive except the clock read
     * zero — which meant a bone set to move with speed, with boost or with
     * damage did not move at all while you set it up. `run` is one dial
     * across all of them; `solo` keeps the rest of the machine still.
     */
    this.bonePreview = { run: 0, weapon: null, solo: true, fire: false };

    this.onChange = () => {};
    this.onSelect = () => {};
    /**
     * Fired immediately before anything mutates the document, with a label
     * describing what is about to happen. The app turns this into an undo
     * step — the editor itself stays ignorant of history.
     */
    this.onBeforeChange = () => {};
    /** Fired when an edit is refused, with a reason worth showing the player. */
    this.onReject = () => {};

    /** Armed by the part library: the document a STAMP click will graft in. */
    this.stampSource = null;

    /** What the EQUIP tool will stick on next. */
    this.equipType = EQUIP.BEAM;
    this.newEquipSize = EQUIP_SIZE_DEFAULT;
    this.stampSize = [1, 1, 1];
    /** What the armed part looks like, for its ghost. See `armStamp`. */
    this.stampBody = null;
    this.stampEdges = null;
    /** Where the stamp's own root sits inside those bounds. */
    this.stampOffset = [0, 0, 0];
    /** Which one it is, when it came out of the catalogue. See `armPart`. */
    this.stampPart = null;
    /** How the catalogue's parts are cut to the machine: 0 is to suit it. */
    this.partFit = { scale: 0, paint: true };

    /**
     * Quarter turns applied to the part about to be placed, about the face
     * it is landing on.
     *
     * Fourteen of the twenty-one shapes have a front and a top — a wedge, a
     * stair, an arch — and without this the only way to point one was to
     * place it and then type into the rotation field.
     */
    this.placeTurn = 0;
    /**
     * Height of the plane a free-floating part lands on. The floor to begin
     * with, so a machine can be built up from the ground; raised and lowered
     * with the wheel.
     */
    this.workPlaneY = 0;
    /** True while the ghost is overlapping something it is not resting on. */
    this.placeBlocked = false;
    /** What the read-out beside the cursor should say, or null for nothing. */
    this.placementHint = null;
    this.onHint = () => {};
    /** Told when the free-placement height moves, so a read-out can follow. */
    this.onWorkPlane = () => {};
    /** Opened and closed around a drag that lays a row of parts. */
    this.onGesture = () => {};

    /**
     * What a finger is allowed to mean here, on top of tapping.
     *
     * `row`: dragging lays parts in a line, the way it does under a mouse.
     * `gather`: tapping adds to what is selected, and dragging draws a box.
     * `pick`: the next tap copies the part it lands on, once.
     *
     * Each stands in for a key held down with the other hand, which a tablet
     * lying on a table does not have.
     */
    this.touch = false;
    this.finger = { row: false, gather: false, pick: false };
    this.onFinger = () => {};
    this._fingers = new Set();

    this._buildEnvironment();
    this._buildOverlays();
    this._buildJointGizmo();
    this._buildGizmo();
    this._bindPointer();
    this._syncCameraButtons();
    this._cursor = { x: 0, y: 0 };
    /** Every spot a drag has put a part in, so the next one is elsewhere. */
    this._spots = new Set();
    /** The face, or the bone, a drag is laying along: fixed by its first part. */
    this._lane = null;
    /** Everything this drag has put down, so the row can be selected as one. */
    this._laid = new Set();
    /** Mirror partners, worked out once per rig rather than once per hover. */
    this._mirrorHostCache = new Map();
    /** Parts taken out of sight so what is behind them can be worked on. */
    this.hidden = new Set();
    /** Parts that refuse to be picked or dragged. */
    this.locked = new Set();
    this.onHidden = () => {};
    this.onLocked = () => {};
    /** What was selected before the current lot. */
    this._selectionWas = [];
    /** Named selections, so a hard-won pick survives the next click. */
    this.selectionSets = new Map();
    this.onSelectionSets = () => {};
    /** The last part actually put down, for getting back to it. */
    this._lastPlaced = null;
    /** The last repeatable thing, for `repeatLast`. */
    this._lastAction = null;
    /** Mixes worth keeping: shape, size and colour together. */
    this.recipes = [];
    this.onRecipes = () => {};
    this.onColor = () => {};
    /** Asked before something irreversible-looking happens. */
    this.onConfirm = (_kind, req) => req.accept?.();
    /** Told the rectangle being dragged, or null when it ends. */
    this.onMarquee = () => {};
    this.time = 0;
    this.active = false;
  }

  /** Backwards-compatible single-selection accessor. */
  get selected() {
    for (const id of this.selection) return id;
    return null;
  }

  // ---------------------------------------------------------- setup

  _buildEnvironment() {
    // The workbench gets the same kind of sky the arena has, a shade
    // lighter. It is mostly here for what it does to the metal: bone shafts
    // and plate accents have nothing to reflect without it.
    this.sky = makeSky(this.renderer, EDITOR_SKY);
    this.scene.background = this.sky.texture;
    this.scene.backgroundIntensity = 0.4;
    this.scene.environment = this.sky.environment;

    const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x3c4964, 0.8);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff4e6, 2.15);
    key.position.set(9, 17, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const d = 15;
    Object.assign(key.shadow.camera, { left: -d, right: d, top: d, bottom: -d, far: 60 });
    key.shadow.normalBias = 0.035;
    key.shadow.bias = -0.0015;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x8fc4ff, 1.05);
    fill.position.set(-9, 4, 8);
    this.scene.add(fill);

    // From behind, and cold: it is what separates a dark machine from a
    // dark wall.
    const rim = new THREE.DirectionalLight(0xb8fff2, 0.9);
    rim.position.set(2, 5, -12);
    this.scene.add(rim);

    // The floor, the metres on it, and which way is forward. See Deck.
    this.deck = new Deck(this.scene);
  }

  _buildOverlays() {
    // One outline box per selected part, pooled.
    this.outlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.outlineMat = new THREE.LineBasicMaterial({
      color: 0xffd166, transparent: true, opacity: 0.95, depthTest: false,
    });
    // The anchor of a multi-selection is what everything else connects TO,
    // so it must be tellable apart at a glance.
    this.anchorMat = new THREE.LineBasicMaterial({
      color: GUIDE, transparent: true, opacity: 1, depthTest: false,
    });
    this.outlineGroup = new THREE.Group();
    this.scene.add(this.outlineGroup);
    this._outlinePool = [];

    // Connection lines: a link is otherwise invisible, and "what moves with
    // what" is the whole point of connecting parts.
    this.linkPositions = new Float32Array(256 * 6);
    const linkGeo = new THREE.BufferGeometry();
    linkGeo.setAttribute('position', new THREE.BufferAttribute(this.linkPositions, 3));
    this.linkLines = new THREE.LineSegments(linkGeo, new THREE.LineBasicMaterial({
      color: 0x8effc9, transparent: true, opacity: 0.7, depthTest: false,
    }));
    this.linkLines.frustumCulled = false;
    this.linkLines.renderOrder = 12;
    this.scene.add(this.linkLines);

    // Ghost of the part about to be placed.
    this.ghostBox = new THREE.BoxGeometry(1, 1, 1);
    /** Ghost bodies for each block shape, cut once and kept. */
    this.ghostShapes = new Map();
    /** And their outlines. */
    this.ghostEdgeGeos = new Map();
    this.boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.ghost = new THREE.Mesh(
      this.ghostBox,
      rimmed(new THREE.MeshBasicMaterial({
        color: GUIDE, transparent: true, opacity: 0.22, depthWrite: false,
      })),
    );
    this.ghostWire = new THREE.LineSegments(
      this.boxEdges,
      new THREE.LineBasicMaterial({ color: GUIDE_PALE, transparent: true, opacity: 0.8, depthTest: false }),
    );
    this.ghost.add(this.ghostWire);
    /**
     * The room the block takes up, under the outline of its actual shape.
     *
     * The outline used to be a box and only a box, which drew a crate round
     * a sphere — but the box is not nothing either: it is the footprint that
     * decides where the next one can go. So both, and the footprint faint.
     */
    this.ghostFootprint = new THREE.LineSegments(this.boxEdges, new THREE.LineBasicMaterial({
      color: GUIDE_PALE, transparent: true, opacity: 0.22, depthTest: false,
    }));
    this.ghostFootprint.visible = false;
    this.ghost.add(this.ghostFootprint);
    this.ghost.visible = false;
    this.ghost.renderOrder = 9;
    this.scene.add(this.ghost);

    /**
     * The other one, when mirrored placement is on.
     *
     * Symmetry is on by default because almost every machine is symmetrical
     * and it halves the work — but "one click puts down two parts" is a
     * surprising thing to learn AFTER clicking. Showing the twin before the
     * click makes the setting explain itself, and a checkbox nobody has to
     * find is worth more than one they have to be told about.
     */
    this.ghostTwin = new THREE.Mesh(this.ghost.geometry, this.ghost.material);
    this.ghostTwin.add(new THREE.LineSegments(
      this.ghostWire.geometry, this.ghostWire.material,
    ));
    this.ghostTwin.visible = false;
    this.ghostTwin.renderOrder = 9;
    this.scene.add(this.ghostTwin);

    /**
     * The line symmetry folds through.
     *
     * Mirrored placement is on by default and the plane it reflects in was
     * invisible — so people build symmetrically against something they
     * cannot see, and only find out where it was by placing a part.
     */
    this.centreLine = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, -14), new THREE.Vector3(0, 0, 14),
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 12, 0),
      ]),
      new THREE.LineDashedMaterial({
        color: GUIDE, transparent: true, opacity: 0.3, dashSize: 0.4, gapSize: 0.3,
      }),
    );
    this.centreLine.computeLineDistances();
    this.centreLine.visible = false;
    this.scene.add(this.centreLine);

    /** Which part the next click would attach to. */
    // White: what is in hand is already the colour of the guides.
    this.hostOutline = new THREE.LineSegments(this.outlineGeo, new THREE.LineBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false,
    }));
    this.hostOutline.visible = false;
    this.hostOutline.renderOrder = 10;
    this.scene.add(this.hostOutline);

    /**
     * Where the floor is, for a part being dropped in mid-air.
     *
     * A part hanging in space with nothing under it gives the eye nothing to
     * measure its height against, and height is the one thing the ghost
     * cannot show on its own.
     */
    const markGeo = new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 33 }, (_, i) => new THREE.Vector3(
        Math.cos((i / 32) * Math.PI * 2) * 0.5, 0, Math.sin((i / 32) * Math.PI * 2) * 0.5,
      )),
    );
    this.planeMark = new THREE.Line(markGeo, new THREE.LineBasicMaterial({
      color: GUIDE, transparent: true, opacity: 0.55,
    }));
    this.planeDrop = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]),
      new THREE.LineBasicMaterial({ color: GUIDE, transparent: true, opacity: 0.4 }),
    );
    this.planeMark.visible = false;
    this.planeDrop.visible = false;
    this.scene.add(this.planeMark);
    this.scene.add(this.planeDrop);

    // voxel cursor
    this.voxCursor = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthTest: false }),
    );
    this.voxCursor.visible = false;
    this.voxCursor.renderOrder = 11;
    this.scene.add(this.voxCursor);
    // The other end of a symmetrical cut, shown before it is made.
    this.voxMirror = this.voxCursor.clone();
    this.voxMirror.material = this.voxCursor.material.clone();
    this.voxMirror.material.opacity = (this.voxCursor.material.opacity ?? 1) * 0.5;
    this.voxMirror.visible = false;
    this.scene.add(this.voxMirror);
  }

  /**
   * The joint read-out for a selected bone. Three lines answer the three
   * questions the bone format keeps raising:
   *
   *   arc   how far it swings, and about which axis
   *   axis  the hinge itself, through the midpoint
   *   far   which half actually moves
   *
   * Without it you have to deploy to the field to find out whether a limb
   * bends the way you meant.
   */
  _buildJointGizmo() {
    const line = (color, count, width = 1) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const mat = new THREE.LineBasicMaterial({
        color, transparent: true, opacity: 1, depthTest: false, linewidth: width,
      });
      const l = new THREE.Line(geo, mat);
      l.frustumCulled = false;
      l.renderOrder = 12;
      return l;
    };

    this.jointArc = line(GUIDE, 33);
    this.jointAxis = line(0xffd166, 2);
    this.jointFar = line(0xffffff, 2);
    this.jointGizmo = new THREE.Group();
    this.jointGizmo.add(this.jointArc, this.jointAxis, this.jointFar);
    this.jointGizmo.visible = false;
    this.scene.add(this.jointGizmo);
  }

  /** Point the joint read-out at whatever single bone is selected. */
  _syncJointGizmo() {
    const parts = this.selectedParts();
    const bone = parts.length === 1 && parts[0].kind === 'bone' ? parts[0] : null;
    const node = bone ? this.rig.nodes.get(bone.id) : null;
    if (!node) {
      this.jointGizmo.visible = false;
      if (this.jointGizmo.parent !== this.scene) this.scene.add(this.jointGizmo);
      return;
    }

    // Ride the bone's own group, so it tracks the machine for free.
    if (this.jointGizmo.parent !== node.group) node.group.add(this.jointGizmo);
    this.jointGizmo.visible = true;
    this.jointGizmo.position.set(0, 0, 0);
    this.jointGizmo.quaternion.identity();

    const L = bone.length;
    const mid = L / 2;
    const r = Math.max(0.42, L * 0.5);
    const axis = this._swingAxis(node);
    const lim = THREE.MathUtils.degToRad(
      bone.custom && bone.boneType === 'custom' && (bone.custom.wave === 'saw')
        ? 180 : Math.min(179, bone.limit),
    );

    const arc = this.jointArc.geometry.attributes.position;
    const n = arc.count - 1;
    for (let i = 0; i <= n; i++) {
      const ang = -lim + (2 * lim * i) / n;
      _v.set(0, r, 0).applyQuaternion(_q.setFromAxisAngle(axis, ang));
      arc.setXYZ(i, _v.x, _v.y + mid, _v.z);
    }
    arc.needsUpdate = true;

    const ax = this.jointAxis.geometry.attributes.position;
    _v.copy(axis).multiplyScalar(r * 0.75);
    ax.setXYZ(0, -_v.x, mid - _v.y, -_v.z);
    ax.setXYZ(1, _v.x, mid + _v.y, _v.z);
    ax.needsUpdate = true;

    const far = this.jointFar.geometry.attributes.position;
    far.setXYZ(0, 0, mid, 0);
    far.setXYZ(1, 0, L, 0);
    far.needsUpdate = true;
  }

  /** The axis this bone actually swings about, matching the animator. */
  _swingAxis(node) {
    return Animator.spinAxisOf(node) ?? new THREE.Vector3(1, 0, 0);
  }

  _buildGizmo() {
    this.pivot = new THREE.Object3D();
    this.scene.add(this.pivot);

    this.gizmo = new TransformControls(this.camera, this.canvas);
    this.gizmo.setSize(0.85);
    this.gizmo.setSpace('world');
    // three r169+ exposes the visual through getHelper(); older builds are
    // Object3D themselves.
    const handles = this.gizmo.getHelper ? this.gizmo.getHelper() : this.gizmo;
    // Pure red, green and blue are the three loudest things a screen can
    // show, on top of the machine being looked at.
    const calmer = { 0xff0000: 0xff6a6a, 0x00ff00: 0x9dff7a, 0x0000ff: 0x5a9dff, 0xffff00: 0xfff0b0 };
    handles.traverse((o) => {
      const to = calmer[o.material?.color?.getHex?.()];
      if (to) o.material.color.setHex(to);
    });
    this.scene.add(handles);

    this.gizmo.addEventListener('dragging-changed', (e) => {
      this.controls.enabled = !e.value;
      if (e.value) this._beginDrag();
      else this._endDrag();
    });
    this.gizmo.addEventListener('objectChange', () => this._applyDrag());

    this._applySnap();
  }

  /** Handles a fingertip can take hold of, and find again. */
  setTouch(on) {
    this.touch = !!on;
    this.gizmo.setSize(this.touch ? 1.15 : 0.85);
    if (!this.touch) this.setFinger({ row: false, gather: false, pick: false });
    return this;
  }

  /** Change what a finger means. See `finger`. */
  setFinger(next) {
    this.finger = { ...this.finger, ...next };
    this._syncCameraButtons();
    this.onFinger(this.finger);
    return this;
  }

  /**
   * How coarse the rotation gizmo is, in degrees.
   *
   * Fifteen was hard-wired while the placement grid became adjustable, so a
   * quarter turn was six drags and five degrees was impossible.
   */
  setTurnStep(deg) {
    this.turnStep = Math.max(1, Number(deg) || 15);
    this._applySnap();
    return this.turnStep;
  }

  _applySnap() {
    this.gizmo.setTranslationSnap(this.snap ? this.snapStep : null);
    this.gizmo.setRotationSnap(
      this.snap ? THREE.MathUtils.degToRad(this.turnStep ?? 15) : null,
    );
  }

  setSnap(on) { this.snap = !!on; this._applySnap(); }

  /**
   * How coarse the grid is, in metres: for what is being placed AND for what
   * is being dragged. The box that sets it sits under "snap to the grid", and
   * the drag went by a quarter of a metre whatever was in it.
   */
  setSnapStep(m) {
    this.snapStep = Number(m) > 0 ? Number(m) : SIZE_STEP;
    this._applySnap();
    return this.snapStep;
  }

  /** Show or hide the line mirrored placement folds through. */
  setSymmetry(on) {
    this.symmetry = !!on;
    this.centreLine.visible = this.symmetry;
    return this;
  }

  /**
   * How big the machine is, in metres, and how big the selection is.
   *
   * A builder of robots never said how big the robot was: the spec strip
   * carried mass, mobility, durability and legs, and a machine seven metres
   * tall was never described as seven metres tall.
   */
  measure() {
    const box = new THREE.Box3();
    const whole = new THREE.Vector3();
    this.rig.root.updateMatrixWorld(true);
    this.rig.bounds.getSize(whole);

    const ids = [...this.selection];
    if (!ids.length) return { whole, selection: null, count: 0 };
    box.makeEmpty();
    for (const id of ids) {
      const node = this.rig.nodes.get(id);
      if (node && this._worldAabb(node, _box2)) box.union(_box2);
    }
    const sel = box.isEmpty() ? null : box.getSize(new THREE.Vector3());
    return { whole, selection: sel, count: ids.length };
  }

  /**
   * Which axes the gizmo offers: the world's, or the part's own.
   *
   * A part on a raked shoulder inherits the rake, so sliding it "outward"
   * along its own thickness was a diagonal drag in world space that nobody
   * could do accurately — and the arrows pointed the wrong way while you
   * tried.
   */
  setGizmoSpace(space) {
    this.gizmoSpace = space === 'local' ? 'local' : 'world';
    this.gizmo.setSpace(this.gizmoSpace);
    // The pivot has to carry the part's rotation for local axes to mean the
    // part's axes; on world axes it stays square.
    this._syncSelectionVisuals();
    return this;
  }

  /**
   * Where a part sits in the MACHINE's frame, not its parent's.
   *
   * The inspector's numbers are measured against whatever the part happens
   * to hang off, so the same height on two different limbs reads as two
   * different numbers — and "are these level?" had no answer anywhere.
   */
  machinePosition(id = this.selected) {
    const node = this.rig.nodes.get(id);
    if (!node) return null;
    this.rig.root.updateMatrixWorld(true);
    node.group.getWorldPosition(_v);
    this.rig.root.worldToLocal(_v);
    return [_v.x, _v.y, _v.z];
  }

  setGizmoMode(mode) {
    this.gizmoMode = mode === 'rotate' ? 'rotate' : 'translate';
    this.gizmo.setMode(this.gizmoMode);
  }

  /**
   * Working needs the left button, so the camera moves to the right one.
   *
   * Placing used to SHARE the left button with the camera: the press landed
   * a part and the drag then swung the view, so every attempt to look round
   * the machine dropped a block first. Sculpting had already been given the
   * button to itself for exactly this reason; placing gets the same deal.
   */
  _syncCameraButtons() {
    const working = SCULPT_TOOLS.has(this.tool) || PART_TOOLS.has(this.tool);
    this.controls.mouseButtons = working
      ? { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    /*
     * And the same division for fingers. One finger turns the view unless it
     * has work to do; two always have the camera, so there is a way to look
     * round whatever is in hand.
     */
    const busy = SCULPT_TOOLS.has(this.tool)
      || (PART_TOOLS.has(this.tool) && this.finger.row)
      || (this.tool === TOOL.SELECT && this.finger.gather);
    this.controls.touches = busy
      ? { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE }
      : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.enableZoom = true;
    /*
     * Only ever ON for the editor that is actually on screen.
     *
     * This used to enable the camera unconditionally, and the constructor
     * calls it before `active` is even set — so a freshly built editor
     * owned the mouse on a canvas every other screen also draws to. The
     * fight then took the pointer with pointer lock, and OrbitControls,
     * which does not check for that the way TransformControls does, called
     * setPointerCapture on a pointer the lock already held and threw.
     */
    this.controls.enabled = this.active === true;
  }

  // ---------------------------------------------------------- assembly

  setAssembly(assembly, { keepCamera = false, keepSelection = false } = {}) {
    // A different machine starts from the floor. Carrying the last one's
    // work height over means the first click on a new build hangs in the
    // air for a reason nobody can see.
    this.workPlaneY = 0;
    this.placeTurn = 0;
    const keep = keepSelection ? [...this.selection] : [];
    // ...and what a part should be cut to is a question about this one.
    if (!keepSelection) this._suits = null;
    if (this.rig) this.rig.dispose();
    this.assembly = assembly;
    this.selection = new Set(keep.filter((id) => assembly.get(id)));
    this._makeRig();
    if (!keepCamera) this._frameCamera();
    this._syncSelectionVisuals();
    this.onChange(this.stats);
    this.onSelect(this.selectedParts());
    return this;
  }

  _makeRig() {
    this.rig = new Rig(this.assembly);
    this.scene.add(this.rig.root);
    this.stats = computeStats(this.assembly, this.rig);
    this.animator = new Animator(this.rig, this.stats);
    this.groundOffset = -this.rig.restLowestY;
    this.rig.root.position.y = this.groundOffset;
    this.rig.root.updateMatrixWorld(true);
    // The rig is thrown away and rebuilt on every structural edit, so
    // anything the BUILDER has switched has to be put back on the new one.
    this.rig.setRingGuides(this.showRingGuides);
    for (const id of this.gimmickOff) this.rig.setGimmickPaused(id, true);
  }

  /** Show or hide the circle a CIRCLE plate draws around itself. */
  setRingGuides(on) {
    this.showRingGuides = !!on;
    this.rig.setRingGuides(this.showRingGuides);
    return this;
  }

  /**
   * Stop or start one plate's gimmick.
   *
   * A building aid, not a property of the machine: a ring turning under the
   * cursor is a ring you cannot place anything on. Whatever is switched off
   * here is still switched on in the field.
   */
  setGimmickRunning(partId, running) {
    if (running) this.gimmickOff.delete(partId);
    else this.gimmickOff.add(partId);
    this.rig.setGimmickPaused(partId, !running);
    return this;
  }

  /** Is this plate's gimmick running in the editor? */
  gimmickRunning(partId) { return !this.gimmickOff.has(partId); }

  /** Rebuild the rig after a structural edit, keeping the selection if we can. */
  rebuild() {
    this._ringsStale = false;
    this._mirrorHostCache.clear();
    const keep = [...this.selection].filter((id) => this.assembly.get(id));
    this.rig.dispose();
    this._makeRig();
    this.selection = new Set(keep);
    // Anything hidden or locked that no longer exists stops being either.
    for (const set of [this.hidden, this.locked]) {
      for (const id of [...set]) if (!this.assembly.get(id)) set.delete(id);
    }
    this._applyHidden();
    // A rebuild makes new materials, so the cut and the glass have to be
    // put back onto them or the view silently reverts mid-edit.
    this._applyViewMode();
    this._syncSelectionVisuals();
    this.onChange(this.stats);
    this.onSelect(this.selectedParts());
  }

  /**
   * Turn the walk preview on or off. Switching it OFF snaps straight back to
   * the rest pose — easing out of a stride over a second reads as "it did not
   * reset", and every measurement the editor makes (bounds, ground offset,
   * the framing) assumes the machine is standing still.
   */
  /**
   * Cut the machine open along an axis.
   *
   * @param {'x'|'y'|'z'|null} axis null puts it back together
   * @param {number} at where the cut sits, in metres from the middle
   */
  setSection(axis, at = 0) {
    if (!axis) {
      this.section = null;
    } else {
      const n = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[axis] ?? [0, 0, 1];
      this.sectionAxis = axis;
      // The plane keeps the near half: the point is to look in from where
      // the camera already is, not to be shown the far wall.
      this.section = new THREE.Plane(new THREE.Vector3(...n).negate(), at);
    }
    this._applyViewMode();
    return this;
  }

  /** Turn the whole machine to glass, so the parts inside are visible. */
  setSeeThrough(on) {
    this.seeThrough = !!on;
    this._applyViewMode();
    return this;
  }

  /**
   * Push the section plane and the glass onto the machine's own materials.
   *
   * Clipping is set on the rig's materials rather than on the renderer so
   * the floor, the guides and the gizmo stay whole — a gizmo cut in half is
   * not a tool anybody can aim.
   */
  _applyViewMode() {
    const planes = this.section ? [this.section] : null;
    this.renderer.localClippingEnabled = !!planes;
    for (const m of this.rig._ownedMaterials ?? []) {
      m.clippingPlanes = planes;
      m.clipShadows = true;
      // Remember what the material looked like before, so turning the glass
      // off does not leave a hull that was already meant to be translucent
      // looking solid.
      if (m.userData.solidOpacity === undefined) {
        m.userData.solidOpacity = m.opacity;
        m.userData.wasTransparent = m.transparent;
      }
      if (this.seeThrough) {
        m.transparent = true;
        m.opacity = Math.min(m.userData.solidOpacity, 0.34);
        m.depthWrite = false;
      } else {
        m.transparent = m.userData.wasTransparent;
        m.opacity = m.userData.solidOpacity;
        m.depthWrite = true;
      }
      m.needsUpdate = true;
    }
    return this;
  }

  setPreviewMotion(on) {
    this.previewMotion = !!on;
    if (!this.previewMotion) this.resetPose();
    return this;
  }

  /** Put every joint back to rest and the body back on the floor, now. */
  resetPose() {
    if (!this.rig) return this;
    this.rig.resetPose();
    this.rig.root.position.set(0, this.groundOffset, 0);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.root.updateMatrixWorld(true);
    this.animator?.stand();
    this._syncSelectionVisuals();
    return this;
  }

  /** Recompute stats without touching the hierarchy. */
  refreshStats() {
    this.stats = computeStats(this.assembly, this.rig);
    this.onChange(this.stats);
    return this.stats;
  }

  _frameCamera() {
    this.rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.rig.root);
    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(1.4, this.rig.boundingRadius);
    this.controls.target.copy(c);
    const dir = new THREE.Vector3(0.68, 0.46, 0.86).normalize();
    // Further back on a screen that is narrower than it is tall: the lens is
    // measured up and down, and it is the sides that would be cut off.
    const back = (r * 2.6 + 2.0) * Math.max(1, 0.86 / Math.max(0.2, this.camera.aspect));
    this.camera.position.copy(c).addScaledVector(dir, back);
    this.controls.update();
  }

  // ---------------------------------------------------------- selection

  selectedParts() {
    return [...this.selection].map((id) => this.assembly.get(id)).filter(Boolean);
  }

  /**
   * The most recently selected part. Connecting attaches everything else to
   * this one, the way "parent to active" works in most 3D editors.
   */
  get anchorId() {
    let last = null;
    for (const id of this.selection) last = id;
    return last;
  }

  /**
   * Back to what was selected before this.
   *
   * Picking a part out of a crowd is work, and one stray click threw it
   * away with nothing to get it back.
   */
  selectBack() {
    const prev = this._selectionWas;
    if (!prev?.length) { this.onReject?.(t('戻れる選択がありません')); return false; }
    this._selectionWas = [...this.selection];
    this.select(prev);
    return true;
  }

  select(idOrIds, additive = false) {
    const ids = idOrIds === null || idOrIds === undefined
      ? []
      : (Array.isArray(idOrIds) ? idOrIds : [idOrIds]);
    // Kept so one stray click is not the end of a hard-won selection.
    if (!additive && this.selection.size) this._selectionWas = [...this.selection];
    if (!additive) this.selection.clear();
    for (const id of ids) {
      if (!this.assembly.get(id)) continue;
      if (additive && this.selection.has(id)) this.selection.delete(id);
      else this.selection.add(id);
    }
    this._syncSelectionVisuals();
    this.onSelect(this.selectedParts());
  }

  /**
   * Add everything below the selection to it.
   *
   * Deleting a part already takes its whole subtree; SELECTING one never
   * did, so "this arm and everything on it" was a job for twenty
   * ctrl-clicks — and the thing you were about to delete could not be
   * looked at first.
   */
  selectSubtree() {
    const out = new Set(this.selection);
    for (const id of this.selection) for (const d of this.assembly.subtree(id)) out.add(d);
    this.select([...out]);
    return this;
  }

  /**
   * Add every part that is the same KIND of thing as what is selected.
   *
   * Same shape for a block, same type for a plate, same bone. "Every wedge"
   * and "every gatling" are the two questions somebody re-colouring or
   * re-sizing a machine actually asks.
   */
  /**
   * Every block wearing the same colour.
   *
   * Recolouring a scheme meant finding all thirty of them by eye, and the
   * ones you missed are the ones on the side you were not looking at.
   */
  selectByColor(index = null) {
    const want = index ?? this.assembly.get(this.selected)?.vox?.dominantColor?.();
    if (typeof want !== 'number' || want < 0) {
      this.onReject?.(t('色を持つブロックを選んでください'));
      return false;
    }
    const out = [];
    for (const p of this.assembly.parts.values()) {
      if (p.kind !== 'block' && p.kind !== 'core') continue;
      if (p.vox?.dominantColor?.() === want) out.push(p.id);
    }
    if (!out.length) return false;
    this.select(out);
    return true;
  }

  /**
   * Jump to the part on the other side.
   *
   * Symmetry places twins and then forgets them; checking that a change made
   * on the left also happened on the right meant hunting for its opposite
   * number in a list where both are called the same thing.
   */
  selectTwin() {
    const ids = [...this.selection].map((id) => this._twinOf(id)).filter(Boolean);
    if (!ids.length) { this.onReject?.(t('反対側のパーツが見つかりません')); return false; }
    this.select(ids);
    return true;
  }

  /** Back to whatever was put down last, wherever the view has wandered to. */
  selectLastPlaced() {
    if (!this._lastPlaced || !this.assembly.get(this._lastPlaced)) {
      this.onReject?.(t('最後に置いたパーツがありません'));
      return false;
    }
    this.select(this._lastPlaced);
    this.frameSelection();
    return true;
  }

  /**
   * Save what is selected under a name, and get it back later.
   *
   * Picking out "the eight thruster housings" is a minute of careful
   * clicking, and it was thrown away by the next click. These survive
   * until the machine is reloaded.
   */
  keepSelection(name) {
    const clean = String(name ?? '').trim();
    if (!clean) return false;
    if (!this.selection.size) { this.onReject?.(t('保存する選択がありません')); return false; }
    this.selectionSets.set(clean, [...this.selection]);
    this.onSelectionSets([...this.selectionSets.keys()]);
    return true;
  }

  useSelection(name) {
    const ids = (this.selectionSets.get(name) ?? []).filter((id) => this.assembly.get(id));
    if (!ids.length) { this.onReject?.(t('そのまとまりのパーツはもうありません')); return false; }
    this.select(ids);
    return true;
  }

  dropSelection(name) {
    if (!this.selectionSets.delete(name)) return false;
    this.onSelectionSets([...this.selectionSets.keys()]);
    return true;
  }

  /**
   * Find blocks that are entirely inside another block.
   *
   * A part swallowed by the armour that grew over it still costs its full
   * weight and can still be shot, and nothing anywhere said it was there —
   * it is the one build mistake that is literally invisible.
   *
   * @returns {string[]} the buried ones, now selected
   */
  findBuried() {
    const boxes = [];
    for (const [id, node] of this.rig.nodes) {
      const box = new THREE.Box3();
      if (!this._worldAabb(node, box)) continue;
      boxes.push({ id, box, volume: box.getSize(_v).x * _v.y * _v.z });
    }
    const buried = [];
    for (const a of boxes) {
      for (const b of boxes) {
        if (a.id === b.id || b.volume <= a.volume) continue;
        if (b.box.containsBox(a.box)) { buried.push(a.id); break; }
      }
    }
    if (!buried.length) { this.onReject?.(t('埋まっているブロックはありません')); return []; }
    this.select(buried);
    this.onReject?.(t('{0} 個が他のブロックの中に完全に埋まっています', [buried.length]));
    return buried;
  }

  /**
   * Move a part to a different face of the same host.
   *
   * Putting a part on the wrong face meant deleting it and placing it again,
   * which loses everything carved into it.
   *
   * @param {number} face 0..5
   */
  moveToFace(face) {
    const ids = this._withTwins(this.selection).filter((id) => {
      const p = this.assembly.get(id);
      return p?.mount?.face !== undefined && this.assembly.get(p.parent);
    });
    if (!ids.length) { this.onReject?.(t('面につけたパーツを選んでください')); return false; }
    this._restPose();
    this.onBeforeChange(t('別の面へ'));
    for (const id of ids) {
      const part = this.assembly.get(id);
      const host = this.assembly.get(part.parent);
      // A twin on the mirrored side has to go to the mirrored face, or a
      // symmetrical pair comes apart the moment either one is moved.
      const want = this._twinOf(id) && part.mount.pos[0] < 0 && FACE_AXIS[face] === 0
        ? face ^ 1
        : face;
      part.mount.face = want;
      part.mount.rot = alignYToFace(want, part.mount.roll ?? 0);
      part.mount.pos = faceAnchor(host, want, part.size ?? [0, 0, 0], null, this.placeGap);
    }
    this.rebuild();
    return true;
  }

  selectSimilar() {
    const seeds = this.selectedParts();
    if (!seeds.length) return this;
    const shapes = new Set();
    const equips = new Set();
    const bones = new Set();
    for (const p of seeds) {
      if (p.kind === 'block') shapes.add(p.shape ?? SHAPE_DEFAULT);
      else if (p.kind === 'equip') equips.add(p.equipType);
      else if (p.kind === 'bone') bones.add(p.boneType);
    }
    const out = new Set(this.selection);
    for (const p of this.assembly.parts.values()) {
      if (p.kind === 'block' && shapes.has(p.shape ?? SHAPE_DEFAULT)) out.add(p.id);
      if (p.kind === 'equip' && equips.has(p.equipType)) out.add(p.id);
      if (p.kind === 'bone' && bones.has(p.boneType)) out.add(p.id);
    }
    this.select([...out]);
    return this;
  }

  /**
   * Everything inside a rectangle on screen.
   *
   * Twenty parts laid in a row took twenty ctrl-clicks to pick up again —
   * and laying rows is the thing the drag tool now does well.
   */
  boxSelect(x0, y0, x1, y1, additive = false) {
    const r = this.canvas.getBoundingClientRect();
    const lo = { x: Math.min(x0, x1), y: Math.min(y0, y1) };
    const hi = { x: Math.max(x0, x1), y: Math.max(y0, y1) };
    this.rig.root.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);

    const hit = [];
    for (const [id, node] of this.rig.nodes) {
      if (this.hidden.has(id) || this.locked.has(id)) continue;
      node.group.getWorldPosition(_v).project(this.camera);
      if (_v.z > 1) continue;                       // behind the camera
      const px = (_v.x * 0.5 + 0.5) * r.width;
      const py = (-_v.y * 0.5 + 0.5) * r.height;
      if (px >= lo.x && px <= hi.x && py >= lo.y && py <= hi.y) hit.push(id);
    }
    this.select(additive ? [...this.selection, ...hit] : hit);
    return this;
  }

  /**
   * Take the selection out of sight, so what is behind it can be worked on.
   *
   * A machine is mostly hull, and the parts worth editing are usually
   * inside it. Cycling the click through what is under the cursor helped
   * pick them; it never helped SEE them.
   */
  hideSelected() {
    for (const id of this.selection) if (id !== this.assembly.rootId) this.hidden.add(id);
    this.select(null);
    this._applyHidden();
    return this;
  }

  /** Hide everything the selection is NOT. */
  isolateSelected() {
    const keep = new Set();
    for (const id of this.selection) {
      for (const d of this.assembly.subtree(id)) keep.add(d);
      let cur = this.assembly.get(id);
      while (cur?.parent) { keep.add(cur.parent); cur = this.assembly.get(cur.parent); }
    }
    if (!keep.size) return this;
    this.hidden.clear();
    for (const id of this.rig.nodes.keys()) if (!keep.has(id)) this.hidden.add(id);
    this._applyHidden();
    return this;
  }

  /** Everything back. */
  showAll() {
    this.hidden.clear();
    this._applyHidden();
    return this;
  }

  _applyHidden() {
    for (const [id, node] of this.rig.nodes) {
      node.group.visible = !this.hidden.has(id);
    }
    this.onHidden(this.hidden.size);
    return this;
  }

  /**
   * Stop a part being picked or dragged.
   *
   * A finished leg is something you want to stop touching by accident, and
   * there was no way to say so.
   */
  lockSelected(on = true) {
    for (const id of this.selection) {
      if (on) this.locked.add(id); else this.locked.delete(id);
    }
    if (on) this.select(null);
    this.onLocked(this.locked.size);
    return this;
  }

  /** Everything unlocked. */
  unlockAll() {
    this.locked.clear();
    this.onLocked(0);
    return this;
  }

  selectAll() {
    this.selection = new Set(this.assembly.subtree(this.assembly.rootId));
    this._syncSelectionVisuals();
    this.onSelect(this.selectedParts());
  }

  clearSelection() { this.select(null); }

  /**
   * Everything that would go if the selection were deleted, including the
   * parts standing on it. Removing a block takes its whole subtree, and a
   * count is the least the button can say before it happens.
   */
  doomedCount() {
    const doomed = new Set();
    for (const id of this.selection) {
      if (id === this.assembly.rootId) continue;
      for (const d of this.assembly.subtree(id)) doomed.add(d);
    }
    return doomed.size;
  }

  /**
   * @param {object} [opts]
   * @param {boolean} [opts.ask] put the question up first when the deletion
   *   is large. Off by default so every internal caller keeps working the
   *   way it did; the Delete KEY turns it on.
   */
  deleteSelected({ ask = false } = {}) {
    const doomed = [...this.selection].filter((id) => id !== this.assembly.rootId);
    if (!doomed.length) return false;
    const n = this.doomedCount();
    /*
     * A big deletion gets asked about.
     *
     * Selecting a limb "with everything under it" and pressing Delete took
     * thirty parts with no question. Undo covers it — but undo on a large
     * machine was measured at 62ms, which is a visible stall, and more to
     * the point the LOAD paths all confirm and this did not: the editor
     * asked before replacing your work and not before destroying it.
     *
     * Only when it is large. A confirmation on every single-block delete is
     * a confirmation people learn to dismiss without reading, which is
     * worse than not having one.
     */
    if (ask && n >= DELETE_ASKS_ABOVE) {
      this.onConfirm('delete', {
        count: n,
        message: t('{0}個のパーツを削除します', [n]),
        note: t('ぶら下がっているパーツも一緒に消えます。Ctrl+Z で戻せます。'),
        yes: t('削除する'),
        danger: true,
        accept: () => this.deleteSelected(),
      });
      return false;
    }
    this.onBeforeChange(n > doomed.length ? t('削除 ({0})', [n]) : t('削除'));
    for (const id of doomed) this.assembly.remove(id);
    this.selection.clear();
    this.rebuild();
    return true;
  }

  /** World-space bounds of one part's group, used for the outline boxes. */
  _partBox(node, out) {
    const part = node.part;
    if (part.kind === 'bone') {
      const L = part.length;
      const r = part.radius;
      node.group.updateMatrixWorld(true);
      out.scale.set(r * 3.4, L * 1.02, r * 3.4);
      out.position.copy(node.group.localToWorld(_v.set(0, L / 2, 0)));
      out.quaternion.copy(node.group.getWorldQuaternion(_q));
    } else if (part.kind === 'equip') {
      // A plate's box hugs the slab, and sits on the surface like the slab does.
      const d = part.size;
      out.scale.set(d * 1.08, EQUIP_THICKNESS * 1.6, d * 1.08);
      node.group.updateMatrixWorld(true);
      out.position.copy(node.group.localToWorld(_v.set(0, EQUIP_THICKNESS / 2, 0)));
      out.quaternion.copy(node.group.getWorldQuaternion(_q));
    } else {
      const [sx, sy, sz] = part.size;
      out.scale.set(sx * 1.04, sy * 1.04, sz * 1.04);
      out.position.copy(node.group.getWorldPosition(_v));
      out.quaternion.copy(node.group.getWorldQuaternion(_q));
    }
  }

  _syncSelectionVisuals() {
    const ids = [...this.selection];

    while (this._outlinePool.length < ids.length) {
      const line = new THREE.LineSegments(this.outlineGeo, this.outlineMat);
      line.renderOrder = 10;
      this._outlinePool.push(line);
      this.outlineGroup.add(line);
    }
    this._outlinePool.forEach((l, i) => { l.visible = i < ids.length; });

    if (!ids.length) {
      this.gizmo.detach();
      this._syncLinkLines();
      this._syncJointGizmo();
      return;
    }

    const anchor = this.anchorId;
    this.rig.root.updateMatrixWorld(true);
    _v2.set(0, 0, 0);
    ids.forEach((id, i) => {
      const node = this.rig.nodes.get(id);
      if (!node) return;
      this._partBox(node, this._outlinePool[i]);
      this._outlinePool[i].material = (ids.length > 1 && id === anchor)
        ? this.anchorMat : this.outlineMat;
      _v2.add(this._outlinePool[i].position);
    });
    _v2.divideScalar(ids.length);

    this.pivot.position.copy(_v2);
    if (this.gizmoSpace === 'local') {
      const node = this.rig.nodes.get(anchor);
      this.pivot.quaternion.copy(node ? node.group.getWorldQuaternion(_q) : _q.identity());
    } else {
      this.pivot.quaternion.identity();
    }
    this.pivot.updateMatrixWorld(true);

    // The gizmo follows the SELECTION, not the tool.
    //
    // It used to appear only under the select tool, so the loop everybody
    // actually runs — place a part, then nudge it into place — cost a mode
    // switch every single time, on a part that was already selected and
    // already showing its numbers in the inspector.
    //
    // It shrinks while a placement tool is armed: the handles sit right over
    // the faces you would click to place the NEXT part, and a smaller arm
    // keeps them out of the way while still being there to grab.
    //
    // Not under a finger. There is no reaching round a handle with one: every
    // second part was the first one, moved.
    if (SCULPT_TOOLS.has(this.tool) || (this.touch && PART_TOOLS.has(this.tool))) {
      this.gizmo.detach();
    } else {
      this.gizmo.attach(this.pivot);
      this.gizmo.setSize(this.tool !== TOOL.SELECT ? 0.55 : this.touch ? 1.15 : 0.85);
    }

    // Last: _syncLinkLines reuses the shared temporaries the centroid was
    // accumulated in, so it must not run before the pivot has been read out.
    this._syncLinkLines();
    this._syncJointGizmo();
  }

  /** Draw a line from each selected part to whatever it is connected to. */
  _syncLinkLines() {
    let n = 0;
    const max = this.linkPositions.length / 6;
    this.rig.root.updateMatrixWorld(true);

    for (const id of this.selection) {
      if (n >= max) break;
      const part = this.assembly.get(id);
      const node = this.rig.nodes.get(id);
      if (!part || !part.parent || !node) continue;
      const host = this.rig.nodes.get(part.parent);
      if (!host) continue;

      node.group.getWorldPosition(_v);
      host.group.getWorldPosition(_v2);
      this.linkPositions.set([_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z], n * 6);
      n++;
    }

    this.linkLines.geometry.setDrawRange(0, n * 2);
    this.linkLines.geometry.attributes.position.needsUpdate = true;
    this.linkLines.visible = n > 0;
  }

  // ---------------------------------------------------------- clipboard

  /**
   * Copy the topmost selected parts. Each becomes a standalone document, so
   * a paste is just a graft — the same code path the part library uses.
   * @returns {Array<{json:object, parent:string, mount:object}>}
   */
  copySelected() { return copyParts(this.assembly, this._dragRoots()); }

  /**
   * Paste clipboard entries back in, nudged off the original so the copy is
   * visible rather than hiding inside its source.
   * @returns {string[]} the ids of the pasted roots
   */
  paste(entries, { offset = null } = {}) {
    // The arithmetic and the bookkeeping live in Clipboard.js, where they
    // can be checked without a scene. What stays here is what the SCENE
    // knows: where a clipping goes when the part it hung off is gone.
    if (!this._room((entries ?? []).map((e) => this._clippingUse(e)))) return [];
    const made = pasteParts(this.assembly, entries, {
      fallback: this.selected ?? this.assembly.rootId,
      offset,
    });
    if (!made.length) this.onReject?.(t('貼り付けできませんでした'));
    return made;
  }

  /** Arm the stamp tool with a part document from the library. */
  /**
   * Paste onto whatever the cursor is over, rather than beside the original.
   *
   * A paste always landed next to where the copy came from, so moving a
   * detail to the other end of the machine was paste-then-drag-then-reparent
   * — three operations for one intention that the cursor had already
   * expressed by being where it was.
   */
  pasteHere(entries) {
    if (!entries?.length) { this.onReject?.(t('コピーしたパーツがありません')); return []; }
    const hits = _ray.intersectObjects(this.rig.pickables, false);
    const host = hits.length ? this.assembly.get(hits[0].object.userData.partId) : null;
    if (!host) { this.onReject?.(t('貼り付ける面にカーソルを合わせてください')); return []; }
    if (!this._room(entries.map((e) => this._clippingUse(e)))) return [];
    this._restPose();
    this.onBeforeChange(t('カーソルの面に貼り付け'));
    const made = [];
    for (const entry of entries) {
      const size = Array.isArray(entry.size) ? entry.size : [entry.size ?? 0.4, 0.1, entry.size ?? 0.4];
      const doc = Assembly.fromJSON(JSON.parse(JSON.stringify(entry.json)));
      // The face the cursor actually hit, and the point on it, so a paste
      // lands where it was aimed rather than in the middle of the panel.
      const hit = hits[0];
      const node = this.rig.nodes.get(host.id);
      _v.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
      node.group.getWorldQuaternion(_q).invert();
      _v.applyQuaternion(_q).normalize();
      const face = dominantFace(_v);
      _v2.copy(hit.point);
      node.group.worldToLocal(_v2);
      const root = this.assembly.graft(doc, host.id, {
        pos: faceAnchor(host, face, size, [_v2.x, _v2.y, _v2.z], this.placeGap),
        rot: alignYToFace(face),
        face,
      });
      if (root) made.push(root.id);
    }
    this.rebuild();
    if (made.length) this.select(made);
    return made;
  }

  armStamp(assembly) {
    this.stampPart = null;
    this._castStamp(assembly);
    return this;
  }

  /**
   * Arm one out of the catalogue, cut to the size of this machine and in its
   * colours. Which side of it the thing is for is settled face by face, as it
   * is held up to them: see `_planPart`.
   */
  armPart(id) {
    const part = partOf(id);
    if (!part) return this.armStamp(null);
    const { scale, paint } = this.partFit;
    const blocks = this.assembly.usage().block;
    const box = this.rig.bounds.getSize(_v).toArray();
    this.stampPart = part;
    // Whatever suited it first goes on suiting it. A machine being put
    // together out of these is a pair of legs to begin with, and every part
    // after them came out smaller than the last.
    this.stampScale = scale || (this._suits ??= sizeFor(box, blocks));
    this._castStamp(fitPart(id, {
      scale: this.stampScale, colours: paint ? coloursOf(this.assembly) : null,
    }));
    return this;
  }

  /** The other one of the pair in the hand, or back again. */
  _turnOver(left) {
    if (this.stampLeft === left || !this.stampSource) return;
    this._castStamp(reflect(this.stampSource), left);
  }

  _castStamp(assembly, left = false) {
    this.stampLeft = left;
    this.stampSource = assembly;
    this.stampBody?.dispose();
    this.stampEdges?.dispose();
    this.stampBody = null;
    this.stampEdges = null;
    if (assembly) {
      // Measure once, so hovering does not rebuild a rig every frame.
      const probe = new Rig(assembly);
      const size = probe.bounds.getSize(_v).clone();
      const mid = probe.bounds.getCenter(_v2).clone();
      this.stampSize = [
        Math.max(0.25, size.x), Math.max(0.25, size.y), Math.max(0.25, size.z),
      ];
      this.stampRoot = boxOf(assembly.get(assembly.rootId));
      // A grafted part is hung by its ROOT, and a part's root is hardly ever
      // the middle of the box it fits in. Without this the ghost was drawn
      // round the root while the part itself arrived somewhere else, and the
      // flush mount pushed out by half a box the part did not fill.
      const root = probe.nodes.get(assembly.rootId);
      if (root) {
        root.group.getWorldPosition(_v);
        this.stampOffset = [_v.x - mid.x, _v.y - mid.y, _v.z - mid.z];
      } else {
        this.stampOffset = [0, 0, 0];
      }
      this.stampBody = castOf(probe.root, mid, this.stampSize);
      // The corners of its blocks, and theirs only: every ball at every joint
      // is made of flats, and drew as a net. Found before it is squeezed into
      // the ghost's cube, which changes what counts as one.
      const blocks = castOf(probe.root, mid, [1, 1, 1], (id) => assembly.get(id)?.kind === 'block');
      if (blocks.attributes.position.count < 60000) {
        this.stampEdges = new THREE.EdgesGeometry(blocks, 24)
          .scale(...this.stampSize.map((v) => 1 / v));
      }
      blocks.dispose();
      probe.dispose();
    }
  }

  // ---------------------------------------------------------- connections

  /**
   * Re-home a part onto another one without moving it a millimetre.
   *
   * A part's stored mount is expressed in its PARENT's frame — including for
   * bones, where the frame runs along the shaft from the bone root. So the
   * conversion is the same for every parent kind, and no rebuild is needed
   * in between: the caller rebuilds once at the end.
   */
  _reparentKeepingWorld(id, parentId) {
    if (!this.assembly.canReparent(id, parentId)) return false;
    const node = this.rig.nodes.get(id);
    const host = this.rig.nodes.get(parentId);
    if (!node || !host) return false;

    _m.copy(host.group.matrixWorld).invert().multiply(node.group.matrixWorld);
    _m.decompose(_v, _q, _s);
    return this.assembly.reparent(id, parentId, { pos: _v.toArray(), rot: _q.toArray() });
  }

  /**
   * Which half of a bone a part rides, or null when its parent is a block.
   * Connecting to a bone can legitimately land on the rigid near half, and
   * silently doing nothing when the joint bends is baffling — so this gets
   * surfaced in the inspector and in the connect message.
   * @returns {'far'|'near'|null}
   */
  boneHalfOf(id) {
    const part = this.assembly.get(id);
    const parent = part?.parent ? this.assembly.get(part.parent) : null;
    if (!parent || parent.kind !== 'bone') return null;
    return ridesFarHalf(part, parent) ? 'far' : 'near';
  }

  /** Connections are defined in the rest pose, never in a posed frame. */
  _restPose() {
    this.rig.resetPose();
    this.rig.root.updateMatrixWorld(true);
  }

  /**
   * Connect every selected part to the last-selected one, so they move with
   * it — which is how a block ends up riding a bone's far half.
   * @returns {{connected:number, skipped:number, rigid:number}}
   */
  connectSelected() {
    const anchor = this.anchorId;
    if (!anchor || this.selection.size < 2) return { connected: 0, skipped: 0, rigid: 0 };
    this._restPose();

    // Only the topmost selected parts move; their children come with them,
    // which keeps any structure you already built intact.
    const movers = this._dragRoots().filter((id) => id !== anchor);
    if (movers.length) this.onBeforeChange(t('連結'));
    const done = [];
    let skipped = 0;
    for (const id of movers) {
      const part = this.assembly.get(id);
      if (!part || part.parent === anchor) { skipped++; continue; }
      if (this._reparentKeepingWorld(id, anchor)) done.push(id);
      else skipped++;
    }
    // Landing on a bone's rigid half is legal but will not articulate.
    const rigid = done.filter((id) => this.boneHalfOf(id) === 'near').length;
    if (done.length) this.rebuild();
    return { connected: done.length, skipped, rigid };
  }

  /** Cut the selection loose: back onto the core segment, in place. */
  disconnectSelected() {
    const root = this.assembly.rootId;
    const movers = this._dragRoots().filter((id) => {
      const part = this.assembly.get(id);
      return part && id !== root && part.parent !== root;
    });
    if (!movers.length) return 0;
    this.onBeforeChange(t('連結解除'));
    this._restPose();
    let disconnected = 0;
    for (const id of this._dragRoots()) {
      const part = this.assembly.get(id);
      if (!part || id === root || part.parent === root) continue;
      if (this._reparentKeepingWorld(id, root)) disconnected++;
    }
    if (disconnected) this.rebuild();
    return disconnected;
  }

  // ---------------------------------------------------------- gizmo drag

  /**
   * Selected parts that have no selected ancestor. Only these get the drag
   * applied: descendants ride along through the hierarchy, and moving them
   * as well would apply the delta to them twice.
   */
  _dragRoots() {
    const ids = [...this.selection];
    const set = new Set(ids);
    return ids.filter((id) => {
      let cur = this.assembly.get(id)?.parent;
      while (cur) {
        if (set.has(cur)) return false;
        cur = this.assembly.get(cur)?.parent;
      }
      return true;
    });
  }

  _beginDrag() {
    this.onBeforeChange(this.gizmoMode === 'rotate' ? t('回転') : t('移動'));
    this.rig.root.updateMatrixWorld(true);
    this._dragStart = {
      pivotInverse: this.pivot.matrixWorld.clone().invert(),
      // Where it started, so the read-out can say how far it has come.
      pivotAt: new THREE.Vector3().setFromMatrixPosition(this.pivot.matrixWorld),
      parts: this._dragRoots().map((id) => {
        const node = this.rig.nodes.get(id);
        return node ? { id, world: node.group.matrixWorld.clone() } : null;
      }).filter(Boolean),
    };
  }

  _applyDrag() {
    if (!this._dragStart) return;
    this.pivot.updateMatrixWorld(true);
    _delta.copy(this.pivot.matrixWorld).multiply(this._dragStart.pivotInverse);

    let needsRebuild = false;
    for (const { id, world } of this._dragStart.parts) {
      _next.multiplyMatrices(_delta, world);
      if (!this._applyWorldTransform(id, _next)) needsRebuild = true;
    }
    if (needsRebuild) {
      // A part crossed a bone's midpoint and changed which half it rides.
      this._pendingRebuild = true;
    }
    this._syncSelectionVisualsDuringDrag();
    this._sayDrag();
  }

  /**
   * Say how far the drag has gone, while it is going.
   *
   * The gizmo moved things smoothly and silently: "two centimetres to the
   * left" was a thing you could only find out by letting go and reading the
   * inspector, and if it was wrong you dragged again by feel.
   */
  _sayDrag() {
    if (!this._dragStart) return;
    _v.setFromMatrixPosition(this.pivot.matrixWorld).sub(this._dragStart.pivotAt);
    const moved = _v.length();
    if (this.gizmoMode === 'rotate') {
      _q.setFromRotationMatrix(_delta);
      const deg = THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(_q.w))));
      this._sayHint(t('回転 {0}°', [deg.toFixed(1)]));
      return;
    }
    const f = (n) => (Math.abs(n) < 0.005 ? '0' : n.toFixed(2));
    this._sayHint(t('移動 {0}, {1}, {2} ・ 計 {3}m', [f(_v.x), f(_v.y), f(_v.z), moved.toFixed(2)]));
  }

  /** Outlines follow, but the gizmo must not be re-attached mid-drag. */
  _syncSelectionVisualsDuringDrag() {
    this.rig.root.updateMatrixWorld(true);
    [...this.selection].forEach((id, i) => {
      const node = this.rig.nodes.get(id);
      if (node && this._outlinePool[i]) this._partBox(node, this._outlinePool[i]);
    });
  }

  _endDrag() {
    this._dragStart = null;
    this._sayHint('');
    if (this._pendingRebuild || this._ringsStale) {
      this._pendingRebuild = false;
      this.rebuild();
    } else {
      this.refreshStats();
      this._syncSelectionVisuals();
    }
    this.onSelect(this.selectedParts());
  }

  /**
   * Write a world matrix back onto a part's mount, converting through its
   * host group. Returns false when the part has crossed a bone's midpoint
   * and now belongs to the other half of that bone.
   */
  _applyWorldTransform(id, world) {
    const node = this.rig.nodes.get(id);
    if (!node || !node.part.mount) return true;
    // Moving anything can change which parts a circle is carrying — the
    // plate as much as the riders. Deciding that means rebuilding the rig,
    // which is too heavy to do on every mouse move, so it is noted here and
    // acted on when the move is finished.
    if (this.rig.rings.length) this._ringsStale = true;

    // A mount is written in the frame the part was BUILT in. That is not
    // always the frame it is sitting in: a circle lends itself its riders,
    // and reading one's new place out of the ring would write the plate's
    // own offset into the machine. It moved the part every time it was
    // nudged, which nothing noticed because it slid along the line it was
    // already on.
    const frame = node.host ?? node.group.parent;
    frame.updateWorldMatrix(true, false);
    _m.copy(frame.matrixWorld).invert().multiply(world);
    _m.decompose(_v, _q, _s);

    const parentPart = this.assembly.get(node.part.parent);
    const inFar = parentPart?.kind === 'bone' && node.host === this.rig.nodes.get(parentPart.id).far;
    const y = inFar ? _v.y + parentPart.length / 2 : _v.y;

    this.assembly.setMount(id, { pos: [_v.x, y, _v.z], rot: _q.toArray() });

    // And put the group itself wherever it actually hangs. For a rider that
    // means inside the ring, and its remembered home has to move with it or
    // the next frame's sync drags it back under the cursor.
    this.rig.rehomeRider(id, world);
    const parent = node.group.parent;
    if (parent === frame) {
      node.group.position.copy(_v);
      node.group.quaternion.copy(_q);
    } else {
      parent.updateWorldMatrix(true, false);
      _m.copy(parent.matrixWorld).invert().multiply(world).decompose(_v2, _q, _s);
      node.group.position.copy(_v2);
      node.group.quaternion.copy(_q);
    }
    node.group.updateMatrixWorld(true);

    // did it change halves?
    if (parentPart?.kind === 'bone') {
      return ridesFarHalf(node.part, parentPart) === inFar;
    }
    return true;
  }

  // ---------------------------------------------------------- editing ops

  /**
   * Resize every block in the selection.
   *
   * All of them, not just the one that happens to be primary. Selecting four
   * legs and dragging the width slider is the whole reason multi-select
   * exists, and it used to change exactly one of them with nothing on screen
   * to say so.
   */
  /**
   * Scale everything selected by a factor, each about its own size.
   *
   * `resizeSelected` sets one size on ALL of them, which is right for four
   * identical legs and destructive for anything else: dragging the width
   * slider with an arm selected used to flatten every block in it to the
   * same cuboid. "A tenth bigger" is the thing people actually mean, and it
   * could not be asked for at all.
   */
  /**
   * The selection, plus each part's opposite number, when symmetry is on.
   *
   * Mirrored placement builds both sides at once and then leaves you to
   * maintain them by hand: re-colour the left shoulder and the right one
   * stays as it was. If the switch says the machine is symmetrical, editing
   * it should keep it that way.
   */
  _withTwins(ids) {
    if (!this.symmetry) return [...ids];
    const out = new Set(ids);
    for (const id of ids) {
      const twin = this._twinOf(id);
      if (twin) out.add(twin);
    }
    return [...out];
  }

  /**
   * The part on the other side of the machine that matches this one: same
   * kind, same size, mirrored position. Null when there is no such part.
   */
  _twinOf(id) {
    const part = this.assembly.get(id);
    const node = this.rig.nodes.get(id);
    if (!part || !node) return null;
    this.rig.root.updateMatrixWorld(true);
    node.group.getWorldPosition(_v);
    this.rig.root.worldToLocal(_v);
    if (Math.abs(_v.x) < 1e-3) return null;          // on the centre line
    const want = -_v.x;
    const y = _v.y;
    const z = _v.z;
    for (const [otherId, other] of this.rig.nodes) {
      if (otherId === id) continue;
      const p = this.assembly.get(otherId);
      if (!p || p.kind !== part.kind) continue;
      if (Array.isArray(p.size) && Array.isArray(part.size)
        && p.size.join() !== part.size.join()) continue;
      other.group.getWorldPosition(_v2);
      this.rig.root.worldToLocal(_v2);
      if (Math.hypot(_v2.x - want, _v2.y - y, _v2.z - z) < 0.12) return otherId;
    }
    return null;
  }

  scaleSelected(factor) {
    const ids = this._withTwins(this.selection).filter((id) => {
      const p = this.assembly.get(id);
      return p && p.kind !== 'bone' && Array.isArray(p.size);
    });
    if (!ids.length || !(factor > 0)) return false;
    this.onBeforeChange(t('寸法 x{0}', [factor.toFixed(2)]));
    let moved = false;
    for (const id of ids) {
      const part = this.assembly.get(id);
      const before = [...part.size];
      this.assembly.setSize(id, part.size.map((v) => v * factor));
      this.rig.refreshSize(id);
      if (this._reseatAfterResize(part, before)) moved = true;
    }
    if (moved) { this.rebuild(); return true; }
    this.refreshStats();
    this._syncSelectionVisuals();
    return true;
  }

  /**
   * Give everything selected the size of the anchor — the one picked last.
   *
   * Matching one block to another was a job of reading three sliders off one
   * part and setting three on the next, at a quarter of a metre a notch.
   */
  /**
   * Resize keeping the proportions the part already has.
   *
   * The size fields are three independent numbers, so making a part "a bit
   * bigger" without squashing it meant working out two more numbers by hand
   * every time — and getting one of them slightly wrong is exactly the kind
   * of error nobody spots until the machine walks.
   *
   * @param {number} axis which field was typed into
   * @param {number} value what it was set to
   */
  resizeKeepingShape(axis, value) {
    const part = this.assembly.get(this.selected);
    if (!part || !Array.isArray(part.size)) return false;
    const was = part.size[axis];
    if (!(was > 0) || !(value > 0)) return false;
    const k = value / was;
    return this.resizeSelected(part.size.map((n) => Math.max(SIZE_STEP, n * k)));
  }

  /**
   * Make the selection exactly as big as the face it stands on.
   *
   * Armour that is meant to cover a panel was sized by eye, and a plate a
   * centimetre short leaves a bright seam that is only visible in the field.
   */
  fitToHost() {
    const ids = this._withTwins(this.selection).filter((id) => {
      const p = this.assembly.get(id);
      return p && p.kind === 'block' && Array.isArray(p.size) && p.mount?.face !== undefined;
    });
    if (!ids.length) { this.onReject?.(t('面につけたブロックを選んでください')); return false; }
    this.onBeforeChange(t('面に合わせる'));
    let done = 0;
    for (const id of ids) {
      const part = this.assembly.get(id);
      const host = this.assembly.get(part.parent);
      if (!Array.isArray(host?.size)) continue;
      // The two axes that lie IN the face; the third is the part's own
      // thickness and is nobody's business but the builder's.
      const normal = FACE_AXIS[part.mount.face];
      if (normal === undefined) continue;
      const size = [...part.size];
      for (let a = 0; a < 3; a++) if (a !== normal) size[a] = host.size[a];
      const before = [...part.size];
      this.assembly.setSize(id, size);
      this.rig.refreshSize(id);
      this._reseatAfterResize(part, before);
      done++;
    }
    if (!done) { this.onReject?.(t('合わせられる面がありません')); return false; }
    this.rebuild();
    return true;
  }

  /** Give every selected bone the anchor bone's length and thickness. */
  matchBoneSelected() {
    const anchor = this.assembly.get(this.anchorId);
    if (anchor?.kind !== 'bone') { this.onReject?.(t('基準にするボーンを最後に選んでください')); return false; }
    const ids = this._withTwins(this.selection)
      .filter((id) => this.assembly.get(id)?.kind === 'bone' && id !== anchor.id);
    if (!ids.length) { this.onReject?.(t('揃えるボーンを選んでください')); return false; }
    this.onBeforeChange(t('ボーンを揃える'));
    for (const id of ids) {
      const bone = this.assembly.get(id);
      bone.length = anchor.length;
      bone.radius = anchor.radius;
    }
    this.rebuild();
    return true;
  }

  matchSizeSelected() {
    const anchor = this.assembly.get(this.anchorId);
    if (!anchor || !Array.isArray(anchor.size)) return false;
    return this.resizeSelected([...anchor.size]);
  }

  /** Keep a flush part flush after its size changed. Shared by both paths. */
  _reseatAfterResize(part, before) {
    const face = part.mount?.face;
    if (!before || face === undefined || FACE_AXIS[face] === undefined) return false;
    const axis = FACE_AXIS[face];
    const grew = ((part.size[axis] ?? 0) - (before[axis] ?? 0)) / 2;
    if (!grew) return false;
    part.mount.pos[axis] += FACE_NORMAL[face][axis] * grew;
    return !this.rig.refreshMount(part.id);
  }

  resizeSelected(size) {
    // Blocks. A plate has a size as well, and it is one number: with a gun
    // among what was selected, the slider for the blocks threw.
    const ids = this._withTwins(this.selection)
      .filter((id) => Array.isArray(this.assembly.get(id)?.size));
    if (!ids.length) return false;
    this.onBeforeChange(t('寸法変更'));
    let moved = false;
    for (const id of ids) {
      const part = this.assembly.get(id);
      const before = part.size ? [...part.size] : null;
      this.assembly.setSize(id, size);
      this.rig.refreshSize(id);
      // A part put down flush against a face STAYS flush. A block grows about
      // its own middle, so half of every millimetre added used to disappear
      // into whatever it was standing on — quietly, from the inside.
      if (this._reseatAfterResize(part, before)) moved = true;
    }
    if (moved) { this.rebuild(); return true; }
    this.refreshStats();
    this._syncSelectionVisuals();
    return true;
  }

  /** Swap the fitted plate for another type, in place. */
  setEquipTypeSelected(type) {
    const id = this.selected;
    const part = this.assembly.get(id);
    if (!part || part.kind !== 'equip' || !EQUIP_META[type]) return false;
    if (part.equipType === type) return true;
    const blocked = this.assembly.blockedBy(type, id);
    if (blocked) { this._sayBlocked(type, blocked); return false; }
    this.onBeforeChange(t('装備変更'));
    this.assembly.setEquipType(id, type);
    if (!this.rig.refreshEquip(id)) this.rebuild();
    this.refreshStats();
    this._syncSelectionVisuals();
    return true;
  }

  /** Resize every PLATE in the selection; blocks and bones are skipped. */
  setEquipSizeSelected(size) {
    const ids = [...this.selection].filter((id) => this.assembly.get(id)?.kind === 'equip');
    if (!ids.length) return false;
    this.onBeforeChange(t('装備の大きさ'));
    let rebuilt = false;
    for (const id of ids) {
      this.assembly.setEquipSize(id, size);
      if (!this.rig.refreshEquip(id)) rebuilt = true;
    }
    if (rebuilt) this.rebuild();
    this.refreshStats();
    this._syncSelectionVisuals();
    return true;
  }

  /**
   * Shift the selection by a world-space delta. Same path the gizmo drag
   * uses, so multi-selections move as one rigid group and children are not
   * moved twice.
   */
  nudgeSelected(delta, label = t('微調整')) {
    const roots = this._dragRoots();
    if (!roots.length) return false;
    this.onBeforeChange(label);

    // _applyWorldTransform takes an absolute matrix, so the delta has to be
    // applied on top of where each part currently is.
    _delta.makeTranslation(delta.x, delta.y, delta.z);
    let needsRebuild = false;
    for (const id of roots) {
      const node = this.rig.nodes.get(id);
      if (!node) continue;
      node.group.updateWorldMatrix(true, false);
      _next.multiplyMatrices(_delta, node.group.matrixWorld);
      if (!this._applyWorldTransform(id, _next)) needsRebuild = true;
    }
    if (needsRebuild || this._ringsStale) {
      // Something crossed a bone's midpoint and changed which half it rides,
      // or a circle has to work out who is on its line again. A nudge is one
      // discrete move, so this is the end of the gesture already.
      this.rebuild();
      return true;
    }

    this.refreshStats();
    this._syncSelectionVisuals();
    this.onSelect(this.selectedParts());
    return true;
  }

  /**
   * A nudge in the direction the player is looking rather than in world axes.
   * "Left" has to mean left on screen, or arrow keys are a puzzle.
   */
  nudgeSelectedByView(right, up, forward, step) {
    if (!this.selection.size) return false;
    this.camera.updateMatrixWorld(true);

    // Screen right and the horizontal "into the screen", both flattened so a
    // tilted camera still nudges along the floor.
    _v.setFromMatrixColumn(this.camera.matrixWorld, 0).setY(0);
    if (_v.lengthSq() < 1e-6) _v.set(1, 0, 0);
    _v.normalize();
    _v2.set(_v.z, 0, -_v.x);              // right x world-up = into the screen

    _s.set(
      (_v.x * right + _v2.x * forward) * step,
      up * step,
      (_v.z * right + _v2.z * forward) * step,
    );
    return this.nudgeSelected(_s);
  }

  /** Which way and how fast the selected SPINNING plates turn. */
  setEquipSpinSelected(spin) {
    const ids = [...this.selection]
      .filter((id) => { const p = this.assembly.get(id); return p?.kind === 'equip' && p.spin; });
    if (!ids.length) return false;
    this.onBeforeChange(t('回転設定'));
    for (const id of ids) this.assembly.setEquipSpin(id, spin);
    this.refreshStats();
    return true;
  }

  /**
   * Change one colour into another, everywhere on the machine.
   *
   * Re-colouring meant selecting every block that used a shade and painting
   * them — and the ones inside the hull had to be found first. A palette
   * entry is a thing the whole machine refers to, so it can be changed in
   * one place.
   */
  replaceColor(from, to) {
    if (from === to) return 0;
    let n = 0;
    for (const part of this.assembly.parts.values()) {
      if (!part.vox) continue;
      if (part.vox.recolor?.(from, to)) n++;
    }
    if (!n) { this.onReject?.(t('その色は使われていません')); return 0; }
    this.onBeforeChange(t('色の置き換え'));
    this.rebuild();
    return n;
  }

  /**
   * Take just the colour of the part under the cursor.
   *
   * The block eyedropper brings the shape and the size across as well, which
   * is right when copying a block and wrong when all you wanted was to match
   * a shade.
   *
   * This was called `pickColorUnderCursor` — and so is the SCULPT
   * eyedropper four hundred lines below, which meant this one had been
   * unreachable since the day that was written: two methods, one name, and
   * the later definition wins silently. The sculpt picker needs a selected
   * block and a hovered cell, so on the assemble side the eyedropper
   * button did nothing at all.
   */
  pickPartColorUnderCursor() {
    const hits = _ray.intersectObjects(this.rig.pickables, false);
    const part = hits.length ? this.assembly.get(hits[0].object.userData.partId) : null;
    const c = part?.vox?.dominantColor?.();
    if (typeof c !== 'number' || c < 0) return null;
    this.colorIndex = c;
    this.onColor?.(c);
    this._hover();
    return c;
  }

  /** Bullet colour, for the plates whose meta allows it. */
  setBulletColorSelected(hex) {
    let changed = false;
    for (const p of this.selectedParts()) {
      if (p.kind !== 'equip') continue;
      if (!changed) this.onBeforeChange(t('弾の色'));
      if (this.assembly.setBulletColor(p.id, hex)) {
        this.rig.refreshEquip(p.id);
        changed = true;
      }
    }
    if (changed) this.onSelect(this.selectedParts());
    return changed;
  }

  /** What kind of machine it is: one choice, and it is the core that makes it. */
  setCoreTraitSelected(trait) {
    if (traitOf(this.assembly.core) === trait) return false;
    this.onBeforeChange(t('コアの特性'));
    const changed = this.assembly.setCoreTrait(trait);
    if (changed) this.rebuild();
    return changed;
  }

  /**
   * What a joint is to start with: by its kind, by how far down its limb it
   * is, and by how the rest of that limb moves.
   *
   * The presets were set joint by joint and one put down here was given the
   * same four numbers wherever it went. The same parts in the same places
   * walked eight degrees away from the machine they were copied from, on
   * average, and nothing on the screen said why.
   */
  _newJoint(boneType, parentId, opts = {}) {
    const { limit, ...rest } = this.boneOpts;
    let up = this.assembly.get(parentId);
    while (up && up.boneType !== boneType) up = up.parent ? this.assembly.get(up.parent) : null;
    const temper = (up && temperOf(this.assembly, up)) || this.temper;
    const joint = jointFor(boneType, placeOf(this.assembly, { parent: parentId }, boneType), temper);
    if (limit !== null) joint.limit = limit;
    return { ...rest, ...joint, ...opts };
  }

  /**
   * Whole limbs, or with the core picked every limb there is, set to move the
   * way one sort of machine does.
   */
  setTemperSelected(temper) {
    if (!isTemper(temper)) return false;
    const picked = [...this.selection];
    const all = picked.some((id) => this.assembly.get(id)?.kind === 'core');
    const ids = all ? null : this._withTwins(picked.filter((id) => {
      const type = this.assembly.get(id)?.boneType;
      return type === BONE.LEG || type === BONE.ARM;
    }));
    if (ids && !ids.length) return false;
    this.onBeforeChange(t('動きの型'));
    this.temper = temper;
    const n = setTemper(this.assembly, temper, ids);
    if (n) this.rebuild();
    return n > 0;
  }

  /**
   * Chain another bone off the far tip of the selected one. Building a leg
   * used to mean clicking exactly on the tip of a rod that is often a few
   * pixels wide.
   */
  addBoneOnTipSelected(opts = {}) {
    const id = this.selected;
    const bone = this.assembly.get(id);
    if (!bone || bone.kind !== 'bone') return false;
    // Both legs of a pair, or the machine it is building has one longer.
    const on = this._withTwins([id]).filter((x) => this.assembly.get(x)?.kind === 'bone');
    if (!this._room([{ bone: 1 }], on.length)) return false;
    this.onBeforeChange(t('ボーン追加'));
    const type = opts.boneType ?? bone.boneType;
    const [made] = on.map((x) => this.assembly.addBoneOnTip(x, type, this._newJoint(type, x, opts)));
    if (!made) return false;
    this.rebuild();
    this.select(made.id);
    return true;
  }

  /**
   * Slide a bone's child along the shaft. `along` is 0..1 of the length, so
   * the caller can say "the tip" or "the root" without knowing the number —
   * which half a child rides on is otherwise a fiddly drag.
   */
  slideAlongBone(along) {
    const id = this.selected;
    const part = this.assembly.get(id);
    const parent = part?.parent ? this.assembly.get(part.parent) : null;
    if (!part || parent?.kind !== 'bone') return false;
    const pos = [...part.mount.pos];
    pos[1] = parent.length * Math.min(1, Math.max(0, along));
    return this.setMountSelected({ pos });
  }

  /** Reshape every BONE in the selection; anything else is skipped. */
  setBoneShapeSelected(shape) {
    const ids = [...this.selection].filter((id) => this.assembly.get(id)?.kind === 'bone');
    if (!ids.length) return false;
    this.onBeforeChange(t('ボーン寸法'));
    for (const id of ids) this.assembly.setBoneShape(id, shape);
    this.rebuild();
    return true;
  }

  /**
   * Re-cut every selected block to a shape. Bones and plates in the
   * selection are simply skipped rather than refusing the whole action.
   */
  setBlockShapeSelected(shape, { force = false } = {}) {
    // Both sides, when the machine says it is symmetrical.
    if (this.symmetry) this.select(this._withTwins(this.selection));
    const ids = [...this.selection].filter((id) => this.assembly.get(id)?.vox);
    if (!ids.length) return false;

    // Re-cutting a block fills its whole grid from the new shape's mask, so
    // anything carved into it goes. That is undoable but it was also
    // SILENT, and carving is the slowest work anybody does here.
    const carved = ids.filter((id) => {
      const part = this.assembly.get(id);
      return part.shape !== shape && part.vox.isCarved(part.shape);
    });
    if (carved.length && !force) {
      this.onConfirm('reshape', {
        count: carved.length,
        message: t('{0}個のブロックの加工が消えます', [carved.length]),
        yes: t('形を変える'),
        accept: () => this.setBlockShapeSelected(shape, { force: true }),
      });
      return false;
    }
    this.onBeforeChange(t('形状'));
    let changed = false;
    for (const id of ids) if (this.assembly.setBlockShape(id, shape)) changed = true;
    if (!changed) return false;
    for (const id of ids) this.rig.refreshBlock(id);
    this.refreshStats();
    return true;
  }

  /** How wide a ring the selected CIRCLE plate turns. */
  setEquipRingSelected(radius) {
    const id = this.selected;
    if (!id) return false;
    this.onBeforeChange(t('サークル半径'));
    if (!this.assembly.setEquipRing(id, radius)) return false;
    // Which parts ride the ring is decided when the rig is built, so the
    // scene graph has to be rebuilt for a new radius to mean anything.
    this.rebuild();
    return true;
  }

  /**
   * Size a freshly placed circle to the machine it landed on.
   *
   * Only ever for a plate that has just been put down, and only when the
   * fitted circle would pick something up. A plate placed on a machine and
   * left at a fixed default draws its line outside everything and turns
   * nothing at all, which reads as a broken part rather than as a number
   * that wants adjusting.
   */
  _fitNewRings(ids) {
    let changed = false;
    for (const id of ids) {
      const part = this.assembly.get(id);
      if (!part || part.kind !== 'equip' || !EQUIP_META[part.equipType]?.ring) continue;
      const fitted = this.rig.fitRingRadius(id);
      if (fitted === null || fitted === part.ringRadius) continue;
      if (this.assembly.setEquipRing(id, fitted)) changed = true;
    }
    // One rebuild for the lot: the ring decides who is on it as it is built.
    if (changed) this.rebuild();
    return changed;
  }

  /** Which way the selected plate's circle lies. */
  setEquipRingPlaneSelected(plane) {
    const id = this.selected;
    if (!id) return false;
    this.onBeforeChange(t('サークルの向き'));
    if (!this.assembly.setEquipRingPlane(id, plane)) return false;
    // Same reason as the radius: turning the ring re-decides who is on it.
    this.rebuild();
    return true;
  }

  /** How much of their attribute's motion the selected bones take, and when. */
  /**
   * Everything about how a bone moves that is not its size.
   *
   * Kept apart from `setBoneShapeSelected` because none of it changes the
   * geometry: a joint limit, an easing or a linkage is a number the animator
   * reads, and rebuilding two hundred meshes to change one is why the panel
   * used to stutter under a slider.
   */
  /**
   * Which bones the bench should move: the picked ones, or all of them.
   *
   * The "all of them" answer is a walk of the whole document, and this is
   * called on every frame the panel is open — so it is worked out when the
   * selection changes and not again.
   */
  _previewIds(moving) {
    if (this.bonePreview.solo) return moving.map((p) => p.id);
    const stamp = `${this.assembly.parts.size}:${this.rig?.joints.length ?? 0}`;
    if (this._allMovingStamp !== stamp) {
      const out = [];
      this.assembly.walk((p) => {
        if (p.kind === 'bone'
          && (p.boneType === 'custom' || p.boneType === BONE.WEAPON || p.link?.to)) out.push(p.id);
      });
      this._allMoving = out;
      this._allMovingStamp = stamp;
    }
    return this._allMoving;
  }

  /**
   * The panel's dial, turned into the signals a fight would send.
   *
   * One number driving all of them: a bone is normally set up against one
   * source, and asking a builder to set eight sliders to see any of it move
   * is asking them not to bother.
   */
  _previewSignals() {
    const run = this.bonePreview.run ?? 0;
    const fire = this.bonePreview.fire;
    this.bonePreview.fire = false;      // read once: a shot is an instant
    return {
      planarSpeed: run * 18,
      speed: run * 18,
      thrust: run,
      boost: run,
      jerk: run * 240,
      gaitFreq: run * 1.6,
      locked: run,
      // These read as "how far gone", so they run the other way.
      hp: 1 - run,
      energy: 1 - run,
      landing: fire ? 20 : 0,
      grounded: 1 - run,
      fired: fire,
      hurt: fire ? 1 : 0,
      activeWeapon: this.bonePreview.weapon,
    };
  }

  /** How far a bone has actually swung on the bench, in degrees. */
  boneReach(id) {
    return Math.round(this.rig?.nodes?.get(id)?.reach ?? 0);
  }

  /** What the bench is pretending, for the panel to draw. */
  setBonePreview(patch) {
    Object.assign(this.bonePreview, patch);
    return this;
  }

  setBoneTravelSelected(patch) {
    const ids = this._withTwins(this.selection)
      .filter((id) => this.assembly.get(id)?.kind === 'bone');
    if (!ids.length) return false;
    this.onBeforeChange(t('ボーンの動き'));
    for (const id of ids) this.assembly.setBoneShape(id, patch);
    this.refreshStats();
    return true;
  }

  /**
   * What a custom bone does, on both sides at once like everything else about
   * a joint. The panel wrote on the one part, past the undo as well.
   */
  setCustomMotionSelected(patch) {
    const ids = this._withTwins(this.selection)
      .filter((id) => this.assembly.get(id)?.boneType === BONE.CUSTOM);
    if (!ids.length) return false;
    this.onBeforeChange(t('カスタム動作'));
    for (const id of ids) this.assembly.setCustomMotion(id, patch);
    this.refreshStats();
    return true;
  }

  /** A weapon bone's two poses. */
  setWeaponMotionSelected(patch) {
    const ids = this._withTwins(this.selection)
      .filter((id) => this.assembly.get(id)?.boneType === BONE.WEAPON);
    if (!ids.length) return false;
    this.onBeforeChange(t('武器の構え'));
    for (const id of ids) this.assembly.setWeaponMotion(id, patch);
    this.refreshStats();
    return true;
  }

  /**
   * Put this bone's settings onto its opposite number.
   *
   * Symmetry places both sides, and then every later change lands on one of
   * them: a machine built symmetrically walks lopsided because the left hip
   * was tuned and the right one was not.
   */
  copyBoneSettingsToTwin() {
    const from = this.assembly.get(this.anchorId);
    if (from?.kind !== 'bone') {
      this.onReject?.(t('もとにするボーンを最後に選んでください'));
      return false;
    }
    const twinId = this._twinOf(from.id);
    const twin = twinId ? this.assembly.get(twinId) : null;
    if (!twin || twin.kind !== 'bone') {
      this.onReject?.(t('反対側のボーンが見つかりません'));
      return false;
    }
    this.onBeforeChange(t('反対側へコピー'));
    this.assembly.setBoneShape(twin.id, {
      limit: from.limit,
      limitBack: from.limitBack,
      limitMode: from.limitMode,
      hinge: from.hinge,
      gain: from.gain,
      lag: from.lag,
      chain: from.chain,
      follow: { ...from.follow },
    });
    twin.custom = { ...from.custom };
    twin.weapon = { ...from.weapon };
    // As it is. The two of a pair are already half a stride apart, and which
    // way is forward is worked out for the machine. See Mirror.js.
    twin.invert = from.invert;
    this.refreshStats();
    return true;
  }

  /**
   * Multiply the effect of every bone from here to the tip.
   *
   * Toning down a five-segment leg was five visits to the same slider, and
   * getting the proportions between them back afterwards was guesswork.
   */
  scaleChainGainSelected(factor) {
    const roots = [...this.selection].filter((id) => this.assembly.get(id)?.kind === 'bone');
    if (!roots.length) return false;
    const seen = new Set();
    const walk = (id) => {
      const part = this.assembly.get(id);
      if (!part || seen.has(id)) return;
      seen.add(id);
      if (part.kind === 'bone') {
        this.assembly.setBoneMotion(id, { gain: (part.gain ?? 1) * factor });
      }
      for (const child of part.children) walk(child.id ?? child);
    };
    this.onBeforeChange(t('先まとめて効き'));
    for (const id of this._withTwins(roots)) walk(id);
    this.refreshStats();
    return true;
  }

  setBoneMotionSelected(motion) {
    const ids = this._withTwins(this.selection)
      .filter((id) => this.assembly.get(id)?.kind === 'bone');
    if (!ids.length) return false;
    this.onBeforeChange(t('関節の効き'));
    for (const id of ids) this.assembly.setBoneMotion(id, motion);
    this.rebuild();
    return true;
  }

  setMountSelected({ pos, rot }) {
    const id = this.selected;
    if (!id) return false;
    this.onBeforeChange(t('位置変更'));
    if (!this.assembly.setMount(id, { pos, rot })) return false;
    // A typed position is a finished move, so a circle can settle who is on
    // it straight away.
    if (this.rig.rings.length || !this.rig.refreshMount(id)) this.rebuild();
    else { this.refreshStats(); this._syncSelectionVisuals(); }
    return true;
  }

  /**
   * Arm a click that names the new parent.
   *
   * Re-hanging a part meant knowing the id of the thing to hang it on and
   * finding that row in a list — which is the one piece of information the
   * builder can see perfectly well by looking at the machine.
   */
  beginReparent() {
    if (!this.selected) { this.onReject?.(t('つなぎ替えるパーツを選んでください')); return false; }
    this._awaitParent = this.selected;
    // A toast, not the placement hint: the hint is rewritten on every
    // pointer move, so a prompt left there would last a single frame.
    this.onReject?.(t('新しい連結先をクリック（Escで中止）'));
    return true;
  }

  cancelReparent() {
    if (!this._awaitParent) return false;
    this._awaitParent = null;
    this.onReject?.(t('つなぎ替えを中止しました'));
    return true;
  }

  /** The armed click landed: whatever is under it becomes the parent. */
  _finishReparent() {
    const child = this._awaitParent;
    this._awaitParent = null;
    const hits = _ray.intersectObjects(this.rig.pickables, false);
    const host = hits.length ? hits[0].object.userData.partId : null;
    if (!host || host === child) { this.onReject?.(t('つなぎ替えを中止しました')); return false; }
    this.select(child);
    if (!this.reparentSelected(host)) {
      this.onReject?.(t('そこにはつなげられません'));
      return false;
    }
    return true;
  }

  reparentSelected(parentId) {
    const id = this.selected;
    if (!id) return false;
    if (!this.assembly.canReparent(id, parentId)) return false;
    this.onBeforeChange(t('連結先変更'));
    this._restPose();
    if (!this._reparentKeepingWorld(id, parentId)) return false;
    this.rebuild();
    return true;
  }

  /**
   * Put a copy of the selection on the other side of the machine.
   *
   * Symmetry only ever worked at the MOMENT of placing, so a machine built
   * with it switched off — or an arm shaped after the fact — could not be
   * made symmetrical at all without doing the whole side again by hand.
   * The reflection is the same one the ghost twin previews.
   *
   * @returns {string[]} the ids of the parts made
   */
  /**
   * Turn the selection round where it stands.
   *
   * Mirroring made a COPY on the other side, which is right for building a
   * second arm and wrong for a part that was simply put on backwards — and
   * the only way to fix that was to work out the angles by hand.
   */
  flipSelected(axis = 'x') {
    const ids = this._dragRoots();
    if (!ids.length) { this.onReject?.(t('反転するパーツを選んでください')); return false; }
    this._restPose();
    this.onBeforeChange(t('その場で反転'));
    const at = { x: 0, y: 1, z: 2 }[axis] ?? 0;
    // A half turn about the axis at right angles to the one being flipped
    // gives the same result as a reflection for anything with a plane of
    // symmetry, and unlike a reflection it stays a rotation — a negative
    // scale would turn the part inside out.
    const about = new THREE.Vector3(...(at === 0 ? [0, 1, 0] : at === 1 ? [1, 0, 0] : [0, 1, 0]));
    for (const id of ids) {
      const part = this.assembly.get(id);
      if (!part?.mount) continue;
      _q.setFromAxisAngle(about, Math.PI);
      part.mount.rot = _q2.fromArray(part.mount.rot).premultiply(_q).toArray();
    }
    this.rebuild();
    return true;
  }

  /**
   * The selection was the core, and the core cannot be copied or moved.
   *
   * Four operations — mirror, repeat, repeat-around, duplicate — all begin
   * by filtering the core out, because it is the one part with no mount to
   * offset from. With only the core selected that left an empty list and
   * they returned in silence: the button worked, the machine did not
   * change, and there was no way to tell which of those had happened.
   *
   * @returns {string[]} always empty, so a caller can `return this._coreOnly()`
   */
  _coreOnly() {
    this.onReject?.(t('コアだけでは実行できません。他のパーツを選んでください。'));
    return [];
  }

  mirrorSelected() {
    this._remember(() => this.mirrorSelected());
    const roots = this._dragRoots().filter((id) => id !== this.assembly.rootId);
    // Said, rather than nothing happening. See _coreOnly.
    if (!roots.length) return this._coreOnly();
    this._restPose();

    const plans = [];
    for (const id of roots) {
      const part = this.assembly.get(id);
      if (!part?.mount) continue;
      const plan = this._mirrorPlan({
        parentId: part.parent, mount: part.mount, size: part.size ?? [1, 1, 1],
      });
      // Anything on the centre line is its own reflection: copying it would
      // put a second one in exactly the same place.
      if (plan) plans.push([part, plan]);
    }
    if (!plans.length) {
      this.onReject?.(t('中心線の上にあるパーツは、反転しても同じ場所です'));
      return [];
    }

    if (!this._roomFor(plans.map(([part]) => part.id))) return [];

    this.onBeforeChange(t('左右反転コピー'));
    const made = [];
    for (const [part, plan] of plans) {
      const twin = this._mirror(part, plan);
      if (twin) made.push(twin.id);
    }
    this.rebuild();
    this._fitNewRings(made);
    this.select(made);
    return made;
  }

  /**
   * Line the selection up on one axis, or space it evenly along one.
   *
   * Everything about arranging parts was one at a time: the gizmo, the
   * arrow keys, or typing three numbers into the inspector. "These four,
   * in a line" and "these five, evenly" are the two things anybody building
   * a row actually wants, and neither could be asked for.
   *
   * Both work in the frame each part is mounted in, which is the frame the
   * numbers in the inspector are in — so what happens matches what is
   * written there.
   *
   * @param {'x'|'y'|'z'} axis
   * @param {'align'|'spread'} how
   */
  arrangeSelected(axis = 'x', how = 'align') {
    this._remember(() => this.arrangeSelected(axis, how));
    const at = { x: 0, y: 1, z: 2 }[axis] ?? 0;
    const parts = this._dragRoots()
      .map((id) => this.assembly.get(id))
      .filter((p) => p?.mount);
    if (parts.length < 2) {
      this.onReject?.(t('2つ以上えらんでください'));
      return false;
    }
    // Only among parts that share a parent: a coordinate means a different
    // place under a different parent, so lining those up would move things
    // to somewhere nobody pointed at.
    const family = new Map();
    for (const p of parts) {
      if (!family.has(p.parent)) family.set(p.parent, []);
      family.get(p.parent).push(p);
    }

    const TITLES = {
      align: t('で揃える'), spread: t('に均等'), min: t('の手前で揃える'), max: t('の奥で揃える'),
    };
    this.onBeforeChange(`${axis.toUpperCase()} ${TITLES[how] ?? TITLES.align}`);
    let touched = 0;
    for (const group of family.values()) {
      if (group.length < 2) continue;
      group.sort((a, b) => a.mount.pos[at] - b.mount.pos[at]);
      if (how === 'align' || how === 'min' || how === 'max') {
        // The average drags nothing further than it has to, which is right
        // for tidying a row and wrong for building a flush edge — for that
        // the outermost one is the one everything else has to meet.
        const to = how === 'align'
          ? group.reduce((sum, q) => sum + q.mount.pos[at], 0) / group.length
          : how === 'min' ? group[0].mount.pos[at] : group[group.length - 1].mount.pos[at];
        for (const p of group) { p.mount.pos[at] = to; touched++; }
      } else {
        const lo = group[0].mount.pos[at];
        const hi = group[group.length - 1].mount.pos[at];
        const gap = (hi - lo) / (group.length - 1);
        group.forEach((p, i) => { p.mount.pos[at] = lo + gap * i; touched++; });
      }
    }
    if (!touched) {
      this.onReject?.(t('同じパーツにつながっているもの同士でしか揃えられません'));
      return false;
    }
    this.rebuild();
    return true;
  }

  /**
   * Repeat the selection along one axis, `n` more times.
   *
   * Eight in a row, or twelve round a deck, was a build anybody could want
   * and nobody could ask for — every one of them placed and nudged by hand.
   */
  repeatSelected(axis = 'x', n = 3, gap = null) {
    this._remember(() => this.repeatSelected(axis, n, gap));
    const roots = this._dragRoots().filter((id) => id !== this.assembly.rootId);
    // The two reasons apart: one is the builder's selection and is worth
    // saying, the other is a count no control can produce.
    if (!roots.length) return this._coreOnly();
    if (n < 1) return [];
    if (!this._roomFor(roots, n)) return [];
    const at = { x: 0, y: 1, z: 2 }[axis] ?? 0;
    this._restPose();
    this.onBeforeChange(t('{0}個ならべる', [n]));

    const made = [];
    for (const id of roots) {
      const part = this.assembly.get(id);
      if (!part?.mount) continue;
      // A step of its own size, unless told otherwise: parts that touch is
      // what "in a row" means for something built out of blocks.
      const step = gap ?? (Array.isArray(part.size) ? part.size[at] : SIZE_STEP);
      const doc = this.assembly.extract(id);
      if (!doc) continue;
      for (let i = 1; i <= n; i++) {
        const pos = [...part.mount.pos];
        pos[at] += step * i;
        const copy = this.assembly.graft(
          Assembly.fromJSON(JSON.parse(JSON.stringify(doc.toJSON()))),
          part.parent,
          { ...part.mount, pos, rot: [...part.mount.rot] },
        );
        if (copy) made.push(copy.id);
      }
    }
    this.rebuild();
    this._fitNewRings(made);
    if (made.length) this.select([...roots, ...made]);
    return made;
  }

  /**
   * Build a limb: a chain of bones with a block on the end.
   *
   * Making one leg was: place a bone, set its length, its thickness and its
   * range, place the next, set three more, place a foot, size it — and then
   * do the whole thing again for the other side. There was no scaffold for
   * the commonest thing anybody builds, so everybody built it a joint at a
   * time.
   *
   * @param {number} segments how many bones in the chain
   * @returns {string[]} everything made
   */
  /**
   * Put the selection halfway between the first two things chosen.
   *
   * Centring a cockpit between two shoulders, or a strut between two struts,
   * was arithmetic done by hand on numbers read off two separate panels.
   */
  centreBetween() {
    const ids = this._dragRoots();
    if (ids.length < 3) {
      this.onReject?.(t('端の2つと、間に置くものを選んでください'));
      return false;
    }
    // The first two picked are the ends; everything else goes between them.
    const [aId, bId, ...rest] = ids;
    const a = this.assembly.get(aId);
    const b = this.assembly.get(bId);
    if (!a?.mount || !b?.mount || a.parent !== b.parent) {
      this.onReject?.(t('端の2つは同じパーツにつながっている必要があります'));
      return false;
    }
    this._restPose();
    this.onBeforeChange(t('あいだに置く'));
    let moved = 0;
    for (const id of rest) {
      const p = this.assembly.get(id);
      if (!p?.mount || p.parent !== a.parent) continue;
      for (let i = 0; i < 3; i++) p.mount.pos[i] = (a.mount.pos[i] + b.mount.pos[i]) / 2;
      moved++;
    }
    if (!moved) {
      this.onReject?.(t('間に置くものが端と同じパーツにつながっていません'));
      return false;
    }
    this.rebuild();
    return true;
  }

  /**
   * A whole limb in one go, hung the way a limb hangs.
   *
   * Straight down for a leg and straight out for an arm was a stilt and a
   * signpost: a leg with no bend in it does not say which way its knee goes,
   * and an arm that sticks out sideways swings like a gate. A thigh that
   * leans and a shin that comes back, and an arm at the machine's side. A
   * leg of three gets a short last bone over the foot, which is an ankle.
   */
  addLimb(boneType = BONE.LEG, { segments = 2, foot = true } = {}) {
    this._remember(() => this.addLimb(boneType, { segments, foot }));
    const parentId = this.selected ?? this.assembly.rootId;
    const parent = this.assembly.get(parentId);
    if (!parent) return [];
    const limb = { block: foot ? 1 : 0, bone: Math.max(1, segments), voxel: foot ? this.assembly.voxRes ** 3 : 0 };
    if (!this._room([limb], this.symmetry ? 2 : 1)) return [];
    this._restPose();
    this.onBeforeChange(t('肢を作る'));

    const made = [];
    const n = Math.max(1, segments);
    const leg = boneType === BONE.LEG;
    // From the underside for a leg, off the side for an arm: its own side.
    this.rig.nodes.get(parentId)?.group.getWorldPosition(_v);
    const out = !leg && this.rig.root.worldToLocal(_v).x < -0.05 ? -1 : 1;
    const face = leg ? 3 : out > 0 ? 0 : 1;
    const start = faceAnchor(parent, face);
    if (!leg) start[0] += out * this.boneOpts.radius;
    // Degrees ahead of straight down, and away from the middle.
    const lean = (i) => (leg ? [i === 0 ? 10 : i === n - 1 && n > 2 ? 0 : i % 2 ? -13 : 8, 0]
      : [i === 0 ? 0 : 12, i === 0 ? 12 : 4]);
    const was = new THREE.Quaternion();
    const now = new THREE.Quaternion();
    const down = new THREE.Quaternion().fromArray(alignYToFace(3));
    let host = parentId;
    let from = start;
    for (let i = 0; i < n; i++) {
      const [fore, side] = lean(i).map(THREE.MathUtils.degToRad);
      now.setFromEuler(new THREE.Euler(-fore, 0, side * out)).multiply(down);
      const opts = this._newJoint(boneType, host);
      if (leg && n > 2 && i === n - 1) opts.length = Math.max(0.5, opts.length * 0.4);
      const bone = this.assembly.addBone(
        host, { pos: from, rot: _q.copy(was).invert().multiply(now).toArray() }, boneType, opts,
      );
      if (!bone) break;
      made.push(bone.id);
      host = bone.id;
      was.copy(now);
      // The next one starts at the tip of the last.
      from = [0, bone.length, 0];
    }
    if (foot && host !== parentId) {
      const tip = this.assembly.get(host);
      // Flat on the floor, whatever the shin over it is doing, and more of it
      // in front than behind.
      const flat = _q.copy(was).invert();
      const ahead = new THREE.Vector3(0, 0, leg ? 0.12 : 0).applyQuaternion(flat);
      const block = this.assembly.addBlock(host, {
        pos: [ahead.x, tip.length + ahead.y, ahead.z], rot: flat.toArray(),
      }, this.colorIndex, {
        size: [0.5, 0.25, 0.75], shape: SHAPE_DEFAULT,
        label: this._blockName(SHAPE_DEFAULT),
      });
      if (block) made.push(block.id);
    }

    // The other side comes free, the way a placed part does.
    if (this.symmetry && made.length) {
      // All of it. The first bone goes where the reflection says and the rest
      // hang off it exactly as they do on this side.
      const twin = this._mirror(this.assembly.get(made[0]));
      if (twin) made.push(...this._within(twin.id));
    }
    this.rebuild();
    this.select(made);
    return made;
  }

  /**
   * Which parts have no opposite number.
   *
   * The centre line is drawn now, but a line does not tell you WHERE the two
   * sides stopped agreeing — and on a forty-part machine that is not a thing
   * anybody can see by looking.
   *
   * @returns {string[]} the odd ones out, selected as a side effect
   */
  findAsymmetry() {
    const odd = [];
    for (const id of this.rig.nodes.keys()) {
      if (id === this.assembly.rootId) continue;
      const part = this.assembly.get(id);
      if (!part) continue;
      const node = this.rig.nodes.get(id);
      node.group.getWorldPosition(_v);
      this.rig.root.worldToLocal(_v);
      // Anything on the centre line is its own reflection.
      if (Math.abs(_v.x) < 0.12) continue;
      if (!this._twinOf(id)) odd.push(id);
    }
    this.select(odd);
    if (!odd.length) this.onReject?.(t('左右で食い違っているパーツはありません'));
    return odd;
  }

  /**
   * Repeat the selection round a circle instead of along a line.
   *
   * The array tool went one way in a straight line. A ring of thrusters, a
   * crown of spikes, six legs round a body — all of those were placed and
   * nudged one at a time, and getting them even was luck.
   */
  repeatAround(count = 6, axis = 'y') {
    const roots = this._dragRoots().filter((id) => id !== this.assembly.rootId);
    if (!roots.length) return this._coreOnly();
    if (count < 2) return [];
    if (!this._roomFor(roots, count - 1)) return [];
    const at = { x: 0, y: 1, z: 2 }[axis] ?? 1;
    const spin = new THREE.Vector3(at === 0 ? 1 : 0, at === 1 ? 1 : 0, at === 2 ? 1 : 0);
    this._restPose();
    this.onBeforeChange(t('円周に{0}個', [count]));

    const made = [];
    for (const id of roots) {
      const part = this.assembly.get(id);
      if (!part?.mount) continue;
      const doc = this.assembly.extract(id);
      if (!doc) continue;
      for (let i = 1; i < count; i++) {
        const turn = (i / count) * Math.PI * 2;
        _q.setFromAxisAngle(spin, turn);
        _v.fromArray(part.mount.pos).applyQuaternion(_q);
        _q2.fromArray(part.mount.rot).premultiply(_q);
        const copy = this.assembly.graft(
          Assembly.fromJSON(JSON.parse(JSON.stringify(doc.toJSON()))),
          part.parent,
          { ...part.mount, pos: _v.toArray(), rot: _q2.toArray() },
        );
        if (copy) made.push(copy.id);
      }
    }
    this.rebuild();
    this._fitNewRings(made);
    if (made.length) this.select([...roots, ...made]);
    return made;
  }

  /**
   * Copy the selection to an exact offset, rather than to wherever the
   * duplicate happens to land.
   */
  duplicateAt(offset = [0, 0, 0]) {
    const roots = this._dragRoots().filter((id) => id !== this.assembly.rootId);
    // Said, rather than nothing happening. See _coreOnly.
    if (!roots.length) return this._coreOnly();
    if (!this._roomFor(roots)) return [];
    this._restPose();
    this.onBeforeChange(t('複製（数値）'));
    const made = [];
    for (const id of roots) {
      const part = this.assembly.get(id);
      if (!part?.mount) continue;
      const doc = this.assembly.extract(id);
      if (!doc) continue;
      const pos = part.mount.pos.map((v, i) => v + (offset[i] ?? 0));
      const copy = this.assembly.graft(
        Assembly.fromJSON(JSON.parse(JSON.stringify(doc.toJSON()))),
        part.parent, { ...part.mount, pos, rot: [...part.mount.rot] },
      );
      if (copy) made.push(copy.id);
    }
    this.rebuild();
    if (made.length) this.select(made);
    return made;
  }

  /**
   * Remember the shape, size and colour in hand, so a mix that took a minute
   * to dial in can be got back in one click.
   */
  /**
   * Take the anchor's angle for everything else selected.
   *
   * Two fins that should rake at the same angle were two sets of three
   * numbers typed twice, and the second set was usually a degree out.
   */
  matchRotationSelected() {
    const anchor = this.assembly.get(this.anchorId);
    if (!anchor?.mount) { this.onReject?.(t('基準にするパーツを最後に選んでください')); return false; }
    const ids = this._dragRoots().filter((id) => id !== anchor.id);
    if (!ids.length) { this.onReject?.(t('揃えるパーツを選んでください')); return false; }
    this._restPose();
    this.onBeforeChange(t('傾きを揃える'));
    for (const id of ids) {
      const part = this.assembly.get(id);
      if (part?.mount) part.mount.rot = [...anchor.mount.rot];
    }
    this.rebuild();
    return true;
  }

  /**
   * Give everything selected the anchor's shape and colour.
   *
   * Deciding what a machine's greebles look like happens once; applying that
   * decision to the twenty already on it was twenty trips through two
   * separate panels.
   */
  matchLookSelected() {
    const anchor = this.assembly.get(this.anchorId);
    if (anchor?.kind !== 'block') { this.onReject?.(t('基準にするブロックを最後に選んでください')); return false; }
    const ids = this._withTwins(this.selection)
      .filter((id) => this.assembly.get(id)?.kind === 'block' && id !== anchor.id);
    if (!ids.length) { this.onReject?.(t('揃えるブロックを選んでください')); return false; }
    const colour = anchor.vox?.dominantColor?.();
    this.onBeforeChange(t('見た目を揃える'));
    for (const id of ids) {
      const part = this.assembly.get(id);
      this.assembly.setBlockShape(id, anchor.shape ?? SHAPE_DEFAULT);
      // Recoloured, not refilled: filling would make a carved block solid
      // again, which is not what "the same colour as that one" means.
      if (typeof colour === 'number' && colour >= 0) part.vox.repaintAll(colour);
    }
    this.rebuild();
    return true;
  }

  keepRecipe() {
    const recipe = {
      shape: this.newBlockShape,
      size: [...this.newBlockSize],
      color: this.colorIndex,
    };
    this.recipes = [recipe, ...this.recipes.filter(
      (r) => r.shape !== recipe.shape || r.size.join() !== recipe.size.join()
        || r.color !== recipe.color,
    )].slice(0, 8);
    this.onRecipes(this.recipes);
    return recipe;
  }

  /** Put one back in hand. */
  useRecipe(i) {
    const r = this.recipes[i];
    if (!r) return null;
    this.newBlockShape = r.shape;
    this.newBlockSize = [...r.size];
    this.colorIndex = r.color;
    this.onColor?.(r.color);
    this._hover();
    return r;
  }

  /**
   * Put the selection back on the machine's centre line.
   *
   * A part meant to be central that ended up a notch off is invisible until
   * the machine walks, and there was no way to say "dead centre" — only to
   * type zero into a field, in a frame that is not the machine's.
   */
  centreSelected() {
    const ids = this._dragRoots().filter((id) => id !== this.assembly.rootId);
    if (!ids.length) return false;
    this._restPose();
    this.onBeforeChange(t('中心へ'));
    this.rig.root.updateMatrixWorld(true);
    for (const id of ids) {
      const part = this.assembly.get(id);
      const node = this.rig.nodes.get(id);
      if (!part?.mount || !node) continue;
      // How far off the centre line it is, in the MACHINE's frame, moved
      // back through the parent's so the stored mount still means it.
      node.group.getWorldPosition(_v);
      this.rig.root.worldToLocal(_v);
      const off = _v.x;
      if (Math.abs(off) < 1e-6) continue;
      _v.set(-off, 0, 0);
      this.rig.root.localToWorld(_v);
      this.rig.root.getWorldPosition(_v2);
      _v.sub(_v2);                                  // a world-space delta
      const host = this.rig.nodes.get(part.parent);
      if (host) {
        host.group.getWorldQuaternion(_q).invert();
        _v.applyQuaternion(_q);
      }
      part.mount.pos[0] += _v.x;
      part.mount.pos[1] += _v.y;
      part.mount.pos[2] += _v.z;
    }
    this.rebuild();
    return true;
  }

  /**
   * Straighten the selection to the world's axes.
   *
   * A part placed on a tilted host inherits the tilt, which is usually what
   * you want and occasionally exactly what you do not — and there was no way
   * back short of typing angles into a field.
   */
  straightenSelected() {
    const ids = this._dragRoots().filter((id) => id !== this.assembly.rootId);
    if (!ids.length) return false;
    this._restPose();
    this.onBeforeChange(t('傾きを戻す'));
    for (const id of ids) {
      const part = this.assembly.get(id);
      const host = this.rig.nodes.get(part?.parent);
      if (!part?.mount || !host) continue;
      // The rotation that cancels the parent's own, so the part ends up
      // square with the world.
      host.group.getWorldQuaternion(_q).invert();
      part.mount.rot = _q.toArray();
    }
    this.rebuild();
    return true;
  }

  /**
   * Do the last thing again.
   *
   * Placing eight of something meant eight trips to the panel; anything the
   * editor can repeat, it now repeats.
   */
  repeatLast() {
    const last = this._lastAction;
    if (!last) { this.onReject?.(t('繰り返せる操作がありません')); return false; }
    last();
    return true;
  }

  /** Remember something worth doing twice. */
  _remember(fn) {
    this._lastAction = fn;
    return fn;
  }

  /** Give every part a name built from a stem, in tree order. */
  renameSelected(stem) {
    const clean = String(stem ?? '').trim();
    if (!clean) return 0;
    const ids = [...this.selection].filter((id) => this.assembly.get(id));
    if (!ids.length) return 0;
    this.onBeforeChange(t('名前を付ける'));
    ids.forEach((id, i) => {
      const part = this.assembly.get(id);
      part.label = ids.length > 1 ? `${clean} ${i + 1}` : clean;
    });
    this.onSelect(this.selectedParts());
    return ids.length;
  }

  /**
   * Duplicate the selection in place, offset slightly so it is visible.
   *
   * Exactly what is selected, and joined up the way it is. Each part used to
   * be made again by hand and hung on its original's parent: a whole arm came
   * out as nine loose parts, every one stuck to the arm it was copied from,
   * and a joint had only its length and its limit to show for itself.
   *
   * @param {'x'|'y'|'z'|null} axis which way the copy steps off the original;
   *   null keeps the old diagonal nudge
   */
  duplicateSelected(axis = null) {
    this._remember(() => this.duplicateSelected(axis));
    const parts = this.selectedParts().filter((p) => p.id !== this.assembly.rootId);
    if (!parts.length) return false;
    const wanted = new Set(parts.map((p) => p.id));
    if (!this._room(parts.map((p) => (
      { [BUDGET[p.kind] ? p.kind : 'block']: 1, voxel: p.vox?.total ?? 0 }
    )))) return false;

    const docs = [];
    for (const p of parts) {
      if (wanted.has(p.parent)) continue;
      // Everything on it, less what was not asked for. Something selected
      // further out, past a part that was not, is a copy of its own.
      const doc = this.assembly.extract(p.id);
      const there = [];
      doc.walk((q) => { there.push(q.id); });
      this._within(p.id).forEach((id, k) => { if (!wanted.has(id)) doc.remove(there[k]); });
      docs.push([p, doc]);
    }

    this.onBeforeChange(t('複製'));
    const made = [];
    for (const [p, doc] of docs) {
      // Clear of the original along the axis asked for, by the original's
      // own width on that axis. A fixed nudge leaves a copy of a big part
      // sitting inside the part it came from, which reads as nothing having
      // happened at all.
      const span = Array.isArray(p.size) ? p.size : [SIZE_STEP, SIZE_STEP, SIZE_STEP];
      const at = { x: 0, y: 1, z: 2 }[axis];
      const step = [0, 0, 0];
      if (at === undefined) { step[0] = SIZE_STEP; step[2] = SIZE_STEP; }
      else step[at] = Math.max(SIZE_STEP, span[at] ?? SIZE_STEP);
      const copy = this.assembly.graft(doc, p.parent, {
        ...p.mount, pos: p.mount.pos.map((v, k) => v + step[k]), rot: [...p.mount.rot],
      });
      if (!copy) continue;
      made.push(...this._within(copy.id));
      this._renumber(copy.id);
    }
    this._sayShort(parts.length - made.length);
    this.rebuild();
    this.select(made);
    return made.length > 0;
  }

  // ---------------------------------------------------------- pointer

  _bindPointer() {
    const el = this.canvas;
    this.painting = false;
    /**
     * Where a press began, so a drag can be told from a click.
     *
     * Everything used to happen on the press itself, which is why looking
     * round the machine dropped a part first. Waiting for the release also
     * buys the one thing a touch screen never had: the ghost is up, and the
     * finger can be moved to aim it, before anything is committed.
     */
    this._press = null;

    this._move = (e) => {
      if (!this.active || this._fingers.size > 1) return;
      this._updateNdc(e);
      const press = this._press;
      if (press && !press.moved
        && Math.hypot(e.clientX - press.x, e.clientY - press.y) > press.slop) {
        press.moved = true;
      }
      // A finger looking round is not offering to put anything down.
      if (press?.finger && press.moved && !press.aim && !press.lays
        && !SCULPT_TOOLS.has(this.tool) && !press.marquee) { this._hideGhost(); return; }
      // Shift and drag with nothing in hand draws a box round parts.
      if (press?.marquee) {
        press.now = { x: e.clientX, y: e.clientY };
        this.onMarquee(this._marqueeRect());
      }
      this._hover();
      // Holding the button and dragging lays a row rather than making one
      // careful click per part.
      if (press?.button === 0 && press.moved && press.lays) this._layAlong();
    };
    this._down = (e) => {
      if (!this.active || (e.button !== 0 && e.button !== 2)) return;
      const finger = e.pointerType === 'touch';
      if (finger) {
        this._fingers.add(e.pointerId);
        if (this._fingers.size > 1) { this._giveUp(); return; }
      }
      // `dragging` is only true once the gizmo's own handler has run, and
      // which listener goes first is not ours to decide. `axis` is set the
      // moment the pointer is over a handle, so it answers the question that
      // actually matters: is this press meant for the gizmo? Getting it
      // wrong now drops a block every time you reach for an arrow.
      if (this.gizmo.dragging) return;
      this._updateNdc(e);
      // A mouse has been over the handle already. A finger arrives on it.
      if (finger && this.gizmo.object) this.gizmo.pointerHover?.({ x: _ndc.x, y: _ndc.y, button: 0 });
      if (this.gizmo.object && this.gizmo.axis) return;
      const placing = PART_TOOLS.has(this.tool);
      const gather = finger && this.finger.gather;
      this._press = {
        x: e.clientX, y: e.clientY, button: e.button, moved: false, laid: 0,
        finger,
        slop: finger ? TAP_SLOP : CLICK_SLOP,
        at: e.timeStamp ?? 0,
        lays: placing && (!finger || this.finger.row),
        aim: false,
        marquee: e.button === 0 && (e.shiftKey || gather) && this.tool === TOOL.SELECT,
        now: { x: e.clientX, y: e.clientY },
        // Read from the PRESS, not the release: holding Ctrl and letting go
        // of it a moment early still means "add to the selection", and it is
        // the press that the person was thinking about.
        additive: e.ctrlKey || e.metaKey || gather,
        pick: e.altKey || (finger && placing && this.finger.pick),
      };
      this._hover();
      if (finger && placing && !this.finger.row) this._aimSoon(this._press);
      if (e.button === 0 && SCULPT_TOOLS.has(this.tool)) this.beginStroke();
    };
    this._up = (e) => {
      this._fingers.delete(e.pointerId);
      if (this.painting) {
        this.painting = false;
        this.refreshStats();
      }
      const press = this._press;
      this._press = null;
      if (press) clearTimeout(press.timer);
      if (press?.aim) this.controls.enabled = this.active === true;
      this._spots.clear();
      this._lane = null;
      this._laid.clear();
      if (!press || !this.active) return;
      if (press.marquee) {
        this.onMarquee(null);
        const r = this.canvas.getBoundingClientRect();
        if (Math.hypot(press.now.x - press.x, press.now.y - press.y) > press.slop) {
          this.boxSelect(
            press.x - r.left, press.y - r.top,
            press.now.x - r.left, press.now.y - r.top,
            press.additive || e.ctrlKey || e.metaKey,
          );
          return;
        }
      }
      if (this._awaitParent) { this._finishReparent(); return; }
      if (press.laid) { this.onGesture(false); return; }
      if (press.moved && !press.aim) return;    // that was the camera, or a row
      if (press.button === 2) { this.deleteUnderCursor(); return; }
      if (SCULPT_TOOLS.has(this.tool)) return;
      // Alt picks the part up instead of putting one down; Ctrl (or Cmd)
      // adds to the selection.
      if (press.pick || e.altKey) {
        this.pickUnderCursor();
        if (this.finger.pick) this.setFinger({ pick: false });
      }
      else this._applyClick(press.additive || e.ctrlKey || e.metaKey);
    };
    this._context = (e) => { if (this.active) e.preventDefault(); };
    /**
     * Shift and the wheel lift the plane a free-floating part lands on.
     *
     * Taken before the camera sees it, or the view zooms at the same time.
     */
    this._wheel = (e) => {
      if (!this.active || !e.shiftKey || !PART_TOOLS.has(this.tool)) return;
      e.preventDefault();
      e.stopPropagation();
      this.liftWorkPlane(e.deltaY < 0 ? 1 : -1);
    };
    this._key = (e) => {
      if (!this.active) return;
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      if (e.code === 'Delete' || e.code === 'Backspace') {
        e.preventDefault();
        this.deleteSelected({ ask: true });
      }
      if (e.code === 'Escape' && this._awaitParent) { e.preventDefault(); this.cancelReparent(); }
      // The brackets size the brush while carving and the selection the rest
      // of the time — resizing a part was a trip to a numeric field, which is
      // a poor way to answer "a bit smaller than that".
      const carving = SCULPT_TOOLS.has(this.tool);
      if (e.code === 'BracketLeft') {
        if (carving) this.setBrush(this.brushPercent - 1);
        else if (this.selection.size) { e.preventDefault(); this.scaleSelected(1 / 1.1); }
      }
      if (e.code === 'BracketRight') {
        if (carving) this.setBrush(this.brushPercent + 1);
        else if (this.selection.size) { e.preventDefault(); this.scaleSelected(1.1); }
      }
      // The one-off cuts, on the keys nearest the tools they belong with.
      if (carving && !e.ctrlKey && !e.metaKey) {
        if (e.code === 'KeyK') { e.preventDefault(); this.sculptOnce('smooth'); }
        if (e.code === 'KeyJ' && e.shiftKey) { e.preventDefault(); this.sculptOnce('flatten'); }
        if (e.code === 'KeyO') { e.preventDefault(); this.sculptOnce('drill'); }
        if (e.code === 'KeyU') { e.preventDefault(); this.repeatCut(); }
        if (e.code === 'KeyI') {
          e.preventDefault();
          const idx = this.pickColorUnderCursor();
          if (idx >= 0) this.onPickColor?.(idx);
        }
        if (e.code === 'Escape' && this.painting) { e.preventDefault(); this.cancelStroke(); }
      }
    };

    /**
     * The cursor left the canvas, so the ghost is no longer an answer.
     *
     * A panel swallows pointer moves, so the ghost simply stopped where it
     * was and went on claiming a part would land there — a promise that was
     * out of date the moment the cursor crossed the edge.
     */
    this._leave = () => {
      if (!this.active || this._press) return;
      this._hideGhost();
    };
    // The system took the finger back: a call, a swipe from the edge. Nothing
    // that was half done is finished by it.
    this._lost = (e) => {
      this._fingers.delete(e.pointerId);
      this._giveUp();
    };

    el.addEventListener('wheel', this._wheel, { capture: true, passive: false });
    el.addEventListener('pointerleave', this._leave);
    el.addEventListener('pointermove', this._move);
    el.addEventListener('pointerdown', this._down);
    el.addEventListener('contextmenu', this._context);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._lost);
    window.addEventListener('keydown', this._key);
  }

  /** Nothing is being offered any more. */
  _hideGhost() {
    this.ghost.visible = false;
    this.ghostTwin.visible = false;
    this.hostOutline.visible = false;
    this.planeMark.visible = false;
    this.planeDrop.visible = false;
    this.voxCursor.visible = false;
    if (this.voxMirror) this.voxMirror.visible = false;
    this.pendingPlacement = null;
    this._sayHint(null);
  }

  /**
   * Held still, a finger stops being a tap and starts being an aim: the view
   * stays where it is, the part follows the finger, and it goes down where it
   * is let go. A tap puts a part under a fingertip that is hiding the place.
   */
  _aimSoon(press) {
    press.timer = setTimeout(() => {
      if (this._press !== press || press.moved || !this.active) return;
      press.aim = true;
      this.controls.enabled = false;
      globalThis.navigator?.vibrate?.(12);
      this._hover();
    }, HOLD_TO_AIM);
  }

  /** A second finger has landed, or the first was taken away: never mind. */
  _giveUp() {
    const press = this._press;
    this._press = null;
    if (press) {
      clearTimeout(press.timer);
      if (press.marquee) this.onMarquee(null);
      if (press.laid) this.onGesture(false);
      if (press.aim) this.controls.enabled = this.active === true;
    }
    if (this.painting) {
      // The first finger of two lands a moment before the other, and in that
      // moment it was a chisel. What has been going on for longer was work.
      if (performance.now() - (press?.at ?? 0) < STROKE_SPARE) this.cancelStroke();
      else { this.painting = false; this.refreshStats(); }
    }
    this._spots.clear();
    this._lane = null;
    this._laid.clear();
    this._hideGhost();
  }

  _updateNdc(e) {
    const r = this.canvas.getBoundingClientRect();
    this._cursor = { x: e.clientX - r.left, y: e.clientY - r.top };
    _ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    _ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    _ray.setFromCamera(_ndc, this.camera);
  }

  _hover() {
    this.voxCursor.visible = false;
    if (this.voxMirror) this.voxMirror.visible = false;
    this.ghost.visible = false;
    this.ghostTwin.visible = false;
    this.hostOutline.visible = false;
    this.planeMark.visible = false;
    this.planeDrop.visible = false;
    if (!this.rig) return;
    if (SCULPT_TOOLS.has(this.tool)) { this._hoverVoxel(); this._sayHint(null); return; }
    if (PART_TOOLS.has(this.tool)) this._hoverGhost();
    else this._sayHint(null);
  }

  /** Tell whoever is drawing the read-out what the cursor is about to do. */
  _sayHint(hint) {
    this.placementHint = hint;
    this.onHint(hint);
  }

  // ---------------------------------------------------------- placement

  /** Where would a new part land, given the current ray? */
  proposePlacement() {
    const plan = this._proposeRaw();
    return plan && this.tool === TOOL.STAMP ? this._hang(plan) : plan;
  }

  _hang(plan) {
    if (plan.ghostOffset) return plan;
    // A graft hangs the part by its ROOT; the ghost and the flush mount are
    // both about the box the part fills. Those are the same point only for a
    // part whose root happens to sit at its own centre, which is not the
    // usual shape of a saved part at all.
    _v.fromArray(this.stampOffset).applyQuaternion(_q.fromArray(plan.mount.rot));
    plan.ghostOffset = [_v.x, _v.y, _v.z];
    plan.mount.pos = [
      plan.mount.pos[0] + _v.x,
      plan.mount.pos[1] + _v.y,
      plan.mount.pos[2] + _v.z,
    ];
    return plan;
  }

  _proposeRaw() {
    // While a drag is laying a row, every part in it belongs to the same
    // face of the same host. See `_proposeInLane`.
    if (this._lane) {
      const forBone = BONE_TOOLS.has(this.tool);
      const forEquip = this.tool === TOOL.EQUIP;
      const d = this.newEquipSize;
      const size = forBone ? [0.4, 0.4, 0.4]
        : forEquip ? [d, EQUIP_THICKNESS, d]
          : (this.tool === TOOL.STAMP ? this.stampSize : this.newBlockSize);
      // Authoritative while a row is being laid. Falling back to the
      // ordinary ray when the face plane is missed would put the next part
      // on whatever the ray DID hit — which, mid-drag, is the part just
      // laid. That is the chain this exists to prevent.
      return this._lane.floating
        ? this._proposeFree(size, forBone, forEquip)
        : this._proposeInLane(this._lane, size, forBone || forEquip);
    }

    const forBone = BONE_TOOLS.has(this.tool);
    const forEquip = this.tool === TOOL.EQUIP;
    // A plate is placed like a bone — by its facing, not by its bulk — so it
    // takes no room in the flush-mount calculation.
    const alignY = forBone || forEquip;
    const d = this.newEquipSize;
    const size = forBone ? [0.4, 0.4, 0.4]
      : forEquip ? [d, EQUIP_THICKNESS, d]
        : (this.tool === TOOL.STAMP ? this.stampSize : this.newBlockSize);
    const hits = _ray.intersectObjects(this.rig.pickables, false);

    if (hits.length) {
      const hit = hits[0];
      const parentId = hit.object.userData.partId;
      const parent = this.assembly.get(parentId);
      const node = this.rig.nodes.get(parentId);
      if (!parent || !node) return null;

      if (parent.kind === 'bone') {
        node.group.updateMatrixWorld(true);
        _v.copy(hit.point);
        node.group.worldToLocal(_v);
        const up = this._snapValue(THREE.MathUtils.clamp(_v.y, 0, parent.length));

        if (forEquip) {
          // A sticker on a rod sits on the SURFACE of the rod, facing out —
          // not buried in the middle of it like a threaded block.
          const rl = Math.hypot(_v.x, _v.z);
          const nx = rl > 1e-5 ? _v.x / rl : 1;
          const nz = rl > 1e-5 ? _v.z / rl : 0;
          _q.setFromUnitVectors(UP_VEC, _v.set(nx, 0, nz));
          return {
            parentId,
            mount: { pos: [nx * parent.radius, up, nz * parent.radius], rot: _q.toArray() },
            size,
          };
        }

        // thread it onto the shaft at the height that was clicked
        if (this.tool === TOOL.STAMP && this.stampPart) return this._planPart(parentId, parent, 2, [0, up, 0]);
        return {
          parentId,
          mount: { pos: [0, up, 0], rot: forBone ? alignYToFace(2) : [0, 0, 0, 1] },
          size,
        };
      }

      // flush against whichever face was clicked
      _v.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
      node.group.getWorldQuaternion(_q).invert();
      _v.applyQuaternion(_q).normalize();
      const face = dominantFace(_v);

      // WHERE on the face, not just which one. Every placement used to land
      // on the middle of the face it was made against, so a row of three
      // across a chest plate meant placing one and dragging the other two.
      // The parent's own frame is the right one to measure in even when the
      // machine is mid-stride: a posed part still knows its own inside.
      _v2.copy(hit.point);
      node.group.worldToLocal(_v2);
      return this._planOnFace(parentId, parent, face, size, alignY, _v2);
    }

    // Empty space: drop it on a horizontal work plane, which is what makes
    // detached, floating parts possible. The plane starts ON THE FLOOR, so
    // "click the ground and build upwards" works; the wheel lifts it.
    //
    // It used to sit at the height of whatever happened to be selected,
    // which meant the height could only be chosen by selecting something
    // else first — a rule written down nowhere.
    return this._proposeFree(size, forBone, forEquip);
  }

  /**
   * A part dropped on the horizontal work plane, belonging to the machine's
   * root. Pulled out so a drag that STARTED in mid-air can go on proposing
   * against the plane instead of falling back to the ray — which, mid-drag,
   * hits the part just laid.
   */
  /**
   * Line a free placement up with the parts already on the machine.
   *
   * The grid is absolute, so a part dropped beside an existing one landed on
   * the nearest quarter-metre and not on the neighbour — which is what
   * everybody was actually aiming at. Within a short reach the ghost takes
   * the neighbour's face or centre line instead of the grid's.
   *
   * @returns {{pos:number[], to:string|null}} the adjusted rest position
   */
  _snapToNeighbour(rest, size) {
    const REACH = 0.14;
    const out = [...rest];
    let to = null;
    const half = [size[0] / 2, size[1] / 2, size[2] / 2];

    // Every candidate line, per axis: the neighbour's two faces and its
    // middle. A face pairs with the ghost's opposite face so they end flush.
    const best = [null, null, null];
    for (const [, node] of this.rig.nodes) {
      if (!this._worldAabb(node, _box2)) continue;
      // The rig's frame is the machine's own; the rest position is measured
      // in the same one, so the ground offset is the only thing between them.
      for (let a = 0; a < 3; a++) {
        const k = 'xyz'[a];
        const lo = _box2.min[k] - (a === 1 ? this.groundOffset : 0);
        const hi = _box2.max[k] - (a === 1 ? this.groundOffset : 0);
        const mid = (lo + hi) / 2;
        for (const [want, label] of [
          [lo - half[a], t('面')], [hi + half[a], t('面')], [mid, t('中心')],
        ]) {
          const d = Math.abs(want - rest[a]);
          if (d > REACH) continue;
          if (!best[a] || d < best[a].d) best[a] = { d, want, label };
        }
      }
    }
    for (let a = 0; a < 3; a++) {
      if (!best[a]) continue;
      out[a] = best[a].want;
      to = t(best[a].label);
    }
    return { pos: out, to };
  }

  _proposeFree(size, forBone, forEquip) {
    _plane.setFromNormalAndCoplanarPoint(
      _v2.set(0, 1, 0), _v.set(0, this.groundOffset + this.workPlaneY, 0),
    );
    const point = _ray.ray.intersectPlane(_plane, new THREE.Vector3());
    if (!point) return null;

    // Measured against the root's REST frame, which we know exactly, rather
    // than through whatever matrix the walk preview has the machine in this
    // frame. Placing during the preview used to leave the part somewhere
    // else the moment the machine stood still again.
    const parentId = this.assembly.rootId;
    const rest = [point.x, point.y - this.groundOffset, point.z];
    if (this.tool === TOOL.STAMP && this.stampPart) {
      this._turnOver(goesLeft(this.stampPart, [0, 0, 0], rest[0]));
    }
    // A part dropped on the plane STANDS on it rather than being buried to
    // the waist in it.
    const lift = forBone || forEquip ? 0 : (size[1] ?? 0) / 2;
    const foot = forBone || forEquip ? [0, 0, 0] : size;
    // The neighbours get first refusal, and the grid catches what is left.
    const near = this.snap && !forBone && !forEquip
      ? this._snapToNeighbour([rest[0], rest[1] + lift, rest[2]], size)
      : { pos: null, to: null };
    const grid = [
      this._snapValue(rest[0], foot[0]),
      this._snapValue(rest[1], foot[1]) + lift,
      this._snapValue(rest[2], foot[2]),
    ];
    return {
      parentId,
      alignedTo: near.to,
      mount: {
        pos: near.pos ?? grid,
        rot: this._turned(forBone ? alignYToFace(3) : [0, 0, 0, 1], 2),
      },
      size,
      floating: true,
    };
  }

  /**
   * The placement rotation with the builder's quarter turns folded in,
   * about the face the part is landing on.
   */
  _turned(rot, face) {
    if (!this.placeTurn) return rot;
    _q.fromArray(rot);
    _v.fromArray(FACE_NORMAL[face]);
    _q2.setFromAxisAngle(_v, (this.placeTurn * Math.PI) / 2);
    return _q2.multiply(_q).toArray();
  }

  /**
   * Would this land inside something that is not what it is resting on?
   *
   * Nothing is refused — burying a block on purpose is a real way to build —
   * but the ghost says so, because the alternative is finding out later by
   * noticing a part is missing from the inside of a machine.
   */
  _overlaps(plan) {
    const host = this.rig.nodes.get(plan.parentId);
    if (!host || BONE_TOOLS.has(this.tool) || this.tool === TOOL.EQUIP) return false;
    // The box round a pair of wings has the machine they are on in it.
    if (this.tool === TOOL.STAMP && this.stampPart) return false;
    host.group.updateMatrixWorld(true);
    const centre = host.group.localToWorld(_v.fromArray(plan.mount.pos)).clone();
    // A hair inside its own footprint, so merely TOUCHING a neighbour — which
    // is exactly what a flush mount is — does not read as a collision.
    const half = new THREE.Vector3().fromArray(plan.size).multiplyScalar(0.5).subScalar(0.06);
    if (half.x <= 0 || half.y <= 0 || half.z <= 0) return false;
    _box.setFromCenterAndSize(centre, half.multiplyScalar(2));
    // Anything further away than the two half-extents put together cannot
    // be touching, and this runs on every mouse move: a cheap distance test
    // first keeps a three-hundred-part machine from costing a matrix
    // decomposition per part per pixel of cursor travel.
    const ghostReach = Math.max(half.x, half.y, half.z);

    for (const [id, node] of this.rig.nodes) {
      if (id === plan.parentId) continue;
      const part = node.part;
      if (!part || part.kind === 'bone' || part.kind === 'equip') continue;
      const reach = ghostReach + Math.max(...(part.size ?? [1, 1, 1]));
      if (node.group.getWorldPosition(_v).distanceToSquared(centre) > reach * reach) continue;
      if (!this._worldAabb(node, _box2)) continue;
      if (_box.intersectsBox(_box2)) return true;
    }
    return false;
  }

  /**
   * Axis-aligned world bounds of one solid part, for coarse overlap tests.
   * Bones and plates are skipped: they are meant to pass through things.
   */
  _worldAabb(node, out) {
    const part = node.part;
    if (!part || part.kind === 'bone' || part.kind === 'equip') return null;
    node.group.updateMatrixWorld(true);
    _s.fromArray(part.size).multiplyScalar(0.5);
    _m.compose(
      node.group.getWorldPosition(_v),
      node.group.getWorldQuaternion(_q),
      _v2.set(1, 1, 1),
    );
    out.makeEmpty();
    for (let i = 0; i < 8; i++) {
      _v.set(
        (i & 1 ? _s.x : -_s.x), (i & 2 ? _s.y : -_s.y), (i & 4 ? _s.z : -_s.z),
      ).applyMatrix4(_m);
      out.expandByPoint(_v);
    }
    return out;
  }

  /**
   * A placement on one face of one part, at a point in that part's frame.
   *
   * Shared by the ordinary hover and by a drag laying a row, so that both
   * put a part in exactly the same place given the same cursor — the row
   * being a sequence of these rather than a separate idea.
   */
  _planOnFace(parentId, parent, face, size, alignY, local) {
    if (this.tool === TOOL.STAMP && this.stampPart) {
      return this._planPart(parentId, parent, face, [local.x, local.y, local.z]);
    }
    const step = alignY ? 0 : size;
    const at = [
      this._snapValue(local.x, step ? step[0] : 0),
      this._snapValue(local.y, step ? step[1] : 0),
      this._snapValue(local.z, step ? step[2] : 0),
    ];
    const pos = faceAnchor(parent, face, alignY ? [0, 0, 0] : size, at, this.placeGap);
    // Whether the face ran out before the cursor did. The read-out says so;
    // silently pinning the ghost to the edge looks like the tool stopped
    // working.
    const axis = FACE_AXIS[face];
    const clamped = [0, 1, 2].some((i) => i !== axis && Math.abs(pos[i] - at[i]) > 1e-6);
    return {
      parentId,
      clamped,
      mount: {
        pos,
        rot: this._turned(alignY ? alignYToFace(face) : [0, 0, 0, 1], face),
        // Kept with the part: resizing it later has to know which way is
        // "out" to stay flush, and that is not recoverable afterwards.
        face,
      },
      size,
    };
  }

  /** Where a part is and how it is turned when the machine stands still, in its own frame. */
  _atRest(id) {
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (let part = this.assembly.get(id); part?.parent; part = this.assembly.get(part.parent)) {
      _q2.fromArray(part.mount.rot);
      p.applyQuaternion(_q2).add(_v3.fromArray(part.mount.pos));
      q.premultiply(_q2);
    }
    return { p, q };
  }

  /**
   * One out of the catalogue, up against a face by the block it is stuck on
   * by.
   *
   * What is on the bench already is turned every way there is: a forearm
   * hangs, a chest slopes, and a shoulder ball was mirrored off the other
   * one. A part that took its direction from the block it was put on came out
   * backwards on half of them. So it is turned to suit the MACHINE, and only
   * then written down in the frame of whatever it is on.
   */
  _planPart(parentId, parent, face, local) {
    const host = this._atRest(parentId);
    const threaded = parent.kind === 'bone';
    const at = _v.fromArray(local).applyQuaternion(host.q).add(host.p);
    const out = new THREE.Vector3().fromArray(FACE_NORMAL[face]).applyQuaternion(host.q);
    // Threaded on a rod it is not on a face at all: it goes on as it was drawn,
    // for whichever side the rod is on.
    const normal = threaded ? [Math.sign(Math.round(at.x * 50)), 0, 0] : out.toArray();
    const left = goesLeft(this.stampPart, normal, at.x);
    if (handed(this.stampPart)) this._turnOver(left);
    const lie = threaded ? new THREE.Quaternion() : lieOf(this.stampPart, normal, left);
    const rot = this._turned(host.q.invert().multiply(lie).toArray(), face);

    let pos = [...local];
    if (!threaded) {
      // How far its root sticks out, along whichever of its own ways is
      // nearest to straight out. By the corners of it, a square root on a
      // sloping face would stand off it on one of them.
      const axis = FACE_AXIS[face];
      _m.makeRotationFromQuaternion(_q.fromArray(rot));
      const row = [0, 1, 2].map((i) => Math.abs(_m.elements[i * 4 + axis]));
      const deep = this.stampRoot[row.indexOf(Math.max(...row))];
      const foot = [0, 0, 0];
      foot[axis] = deep;
      const n = _v3.fromArray(FACE_NORMAL[face]).applyQuaternion(_q.invert());
      const drawn = _v.copy(lieOut(this.stampPart, left));
      if (n.dot(drawn) < -0.5) {
        // Hung from underneath, and still the right way up: it is the top of
        // it that meets the machine, and not the block at the bottom.
        const [w, h, d] = this.stampSize;
        const reach = n.dot(_v2.fromArray(this.stampOffset))
          + (Math.abs(n.x) * w + Math.abs(n.y) * h + Math.abs(n.z) * d) / 2;
        foot[axis] = Math.max(deep, reach * 2);
      }
      pos = faceAnchor(parent, face, foot, local.map((v) => this._snapValue(v)), this.placeGap);
    }
    _v.fromArray(this.stampOffset).applyQuaternion(_q.fromArray(rot));
    return {
      parentId, left, mount: { pos, rot, face }, size: this.stampSize, ghostOffset: _v.toArray(),
    };
  }

  /**
   * Where the next part in a drag goes.
   *
   * A row is laid along ONE face of ONE part. Left to the ordinary hover it
   * was not: every placement selected itself, the next ray hit the block
   * just laid, and the row became a chain growing off its own end — twenty
   * nine parts from one drag across a four-metre deck, of which exactly one
   * was on the deck and twenty eight were threaded onto each other, wandering
   * as they went. In the fight that chain rides its own first block, so
   * deleting that block deletes all of them.
   */
  _proposeInLane(lane, size, alignY) {
    const node = this.rig.nodes.get(lane.parentId);
    const parent = this.assembly.get(lane.parentId);
    if (!node || !parent) return null;
    node.group.updateMatrixWorld(true);
    if (parent.kind === 'bone') return this._proposeAlong(lane, node, parent, size, alignY);

    // The plane of the face, in world space, and where the ray crosses it.
    const n = FACE_NORMAL[lane.face];
    const axis = FACE_AXIS[lane.face];
    _v.set(n[0], n[1], n[2]).applyQuaternion(node.group.getWorldQuaternion(_q)).normalize();
    const half = boxOf(parent)[axis] / 2;
    _v2.set(n[0] * half, n[1] * half, n[2] * half);
    node.group.localToWorld(_v2);
    _plane.setFromNormalAndCoplanarPoint(_v, _v2);
    const hit = _ray.ray.intersectPlane(_plane, new THREE.Vector3());
    if (!hit) return null;

    node.group.worldToLocal(hit);
    return this._planOnFace(lane.parentId, parent, lane.face, size, alignY, hit);
  }

  /**
   * The same down a bone, which has no faces: beads on a rod, each clear of
   * the last. Reading a face off it threw on the second one, so that dragging
   * a block along an arm put one on and stopped the garage.
   */
  _proposeAlong(lane, node, bone, size, alignY) {
    // The plane the rod lies in that is turned most towards the camera.
    const along = _v.set(0, 1, 0).applyQuaternion(node.group.getWorldQuaternion(_q)).normalize();
    node.group.getWorldPosition(_v2);
    const facing = _v3.copy(this.camera.position).sub(_v2);
    facing.addScaledVector(along, -facing.dot(along));
    if (facing.lengthSq() < 1e-6) return null;
    _plane.setFromNormalAndCoplanarPoint(facing.normalize(), _v2);
    const hit = _ray.ray.intersectPlane(_plane, new THREE.Vector3());
    if (!hit) return null;
    node.group.worldToLocal(hit);

    const { mount } = lane;
    const bead = alignY ? size[0] : size[1];
    const from = mount.pos[1];
    const up = from + Math.round((hit.y - from) / bead) * bead;
    if (up < -1e-6 || up > bone.length + 1e-6) return null;
    return {
      parentId: lane.parentId,
      mount: { ...mount, pos: [mount.pos[0], up, mount.pos[2]], rot: [...mount.rot] },
      size,
      // The first one of the row was hung already, and this one is from it.
      ghostOffset: this.tool === TOOL.STAMP
        ? _v.fromArray(this.stampOffset).applyQuaternion(_q.fromArray(mount.rot)).toArray() : undefined,
    };
  }

  /** The marquee rectangle in canvas pixels, or null. */
  _marqueeRect() {
    const p = this._press;
    if (!p?.marquee) return null;
    const r = this.canvas.getBoundingClientRect();
    return {
      x: Math.min(p.x, p.now.x) - r.left,
      y: Math.min(p.y, p.now.y) - r.top,
      w: Math.abs(p.now.x - p.x),
      h: Math.abs(p.now.y - p.y),
    };
  }

  /**
   * Put the camera on one of the cardinal views.
   *
   * A machine is symmetrical and is looked at from the front, the side and
   * above more than from anywhere else — and getting back to those by hand
   * with an orbit control is fiddly enough that nobody bothers.
   */
  setView(which = 'front') {
    const target = this.controls.target.clone();
    const d = Math.max(6, this.rig.boundingRadius * 3.2);
    const at = {
      front: [0, 0, d], back: [0, 0, -d], left: [-d, 0, 0], right: [d, 0, 0],
      top: [0, d, 0.001], iso: [d * 0.7, d * 0.55, d * 0.7],
    }[which] ?? [0, 0, d];
    this.camera.position.set(target.x + at[0], target.y + at[1], target.z + at[2]);
    this.camera.lookAt(target);
    this.controls.update();
    return this;
  }

  _snapValue(v, footprint = 0) {
    // The grid is never finer than the thing being put on it.
    //
    // With a quarter-metre grid and a half-metre block, two placements a
    // notch apart overlap by half — a grid that lets you do that is not
    // helping you tile anything. The setting still governs everything
    // smaller than a block, which is what it is for.
    const step = Math.max(this.snapStep || SIZE_STEP, footprint || 0);
    return this.snap ? Math.round(v / step) * step : v;
  }

  _hoverGhost() {
    // An unarmed stamp has nothing to show. The old guard set the ghost
    // invisible and then the next line turned it straight back on.
    if (this.tool === TOOL.STAMP && !this.stampSource) {
      this.pendingPlacement = null;
      this._sayHint({ text: t('「パーツ庫」の ＜配置＞ で選びます。'), blocked: true });
      return;
    }
    const plan = this.proposePlacement();
    this.pendingPlacement = plan;
    if (!plan) { this._sayHint(null); return; }
    const host = this.rig.nodes.get(plan.parentId);
    if (!host) { this._sayHint(null); return; }

    host.group.updateMatrixWorld(true);
    _v.fromArray(plan.mount.pos);
    if (plan.ghostOffset) _v.sub(_v2.fromArray(plan.ghostOffset));
    host.group.localToWorld(_v);
    this.ghost.position.copy(_v);
    this.ghost.quaternion.copy(host.group.getWorldQuaternion(_q))
      .multiply(_q.fromArray(plan.mount.rot));

    if (BONE_TOOLS.has(this.tool)) {
      const L = this.boneOpts.length;
      this.ghost.scale.set(this.boneOpts.radius * 3, L, this.boneOpts.radius * 3);
      this.ghost.translateY(L / 2);
    } else if (this.tool === TOOL.EQUIP) {
      this.ghost.scale.fromArray(plan.size);
      this.ghost.translateY(EQUIP_THICKNESS / 2);
    } else {
      this.ghost.scale.fromArray(plan.size);
    }
    // The preview shows the SHAPE that is armed, not a stand-in box: picking
    // "球" and being shown a cube is the cursor telling you the wrong thing.
    // Nor a part off the shelf: that was a crate, whatever was in it.
    const armed = this.tool === TOOL.STAMP ? this.stampBody : null;
    this.ghost.geometry = this.tool === TOOL.BLOCK
      ? this._ghostGeometry(this.newBlockShape, plan.size)
      : armed ?? this.ghostBox;
    // The outline follows the same shape. A box drawn round a sphere is the
    // cursor telling you the wrong thing twice over — once in the fill, and
    // again in the only part of it that shows through the machine.
    this.ghostWire.geometry = this.tool === TOOL.BLOCK
      ? this._ghostEdges(this.newBlockShape, plan.size)
      : (armed && this.stampEdges) || this.boxEdges;
    this.ghostFootprint.visible = this.tool === TOOL.BLOCK
      ? this.newBlockShape !== SHAPE_DEFAULT : !!(armed && this.stampEdges);

    this.placeBlocked = this._overlaps(plan);
    this.ghost.material.color.setHex(this.placeBlocked ? 0xff6a5c : GUIDE);
    this.ghostWire.material.color.setHex(this.placeBlocked ? 0xffb0a8 : GUIDE_PALE);

    this.ghost.visible = true;

    // Who it will belong to. Half of what a placement decides is invisible
    // otherwise: the parent is what the part moves with once the machine is
    // on its feet.
    // Which part it will belong to — INCLUDING in mid-air, where it matters
    // most. A block dropped thirty metres from the machine still rides the
    // machine, and that was the one case with nothing on screen to say so.
    this._partBox(host, this.hostOutline);
    this.hostOutline.visible = true;

    // And, in mid-air, how high off the floor it is.
    if (plan.floating) {
      const y = this.groundOffset + this.workPlaneY;
      this.planeMark.position.set(this.ghost.position.x, y + 0.004, this.ghost.position.z);
      this.planeMark.scale.setScalar(Math.max(1, plan.size[0] * 1.6));
      this.planeMark.visible = true;
      this.planeDrop.position.copy(this.planeMark.position);
      this.planeDrop.scale.set(1, Math.max(0.001, this.ghost.position.y - y), 1);
      this.planeDrop.visible = true;
    }

    this._sayHint({
      text: this._planLabel(plan),
      // The colour, as the colour. It is chosen in the far corner of the
      // screen and was the one thing about the next block this read-out did
      // not say — and a palette index is not something anybody can read.
      tint: this.tool === TOOL.BLOCK ? this.assembly.palette.get(this.colorIndex) : null,
      blocked: this.placeBlocked,
      x: this._cursor.x,
      y: this._cursor.y,
    });
    this._hoverGhostTwin(plan);
  }

  /** One line describing what a click would put down, and where. */
  _planLabel(plan) {
    const d = plan.size.map((n) => n.toFixed(2)).join('x');
    if (BONE_TOOLS.has(this.tool)) return t('ボーン {0}', [this.boneOpts.length.toFixed(2)]);
    if (this.tool === TOOL.EQUIP) {
      return `${t(EQUIP_META[this.equipType]?.label ?? '')} ${this.newEquipSize.toFixed(2)}`;
    }
    // By name: it is somebody's own, and there may be three of them.
    if (this.tool === TOOL.STAMP) {
      const name = this.stampPart ? t(this.stampPart.label) : this.stampSource?.name;
      return `${name || t('パーツ')} ${d}`;
    }
    const shape = t(SHAPES[this.newBlockShape]?.label ?? '');
    const turn = this.placeTurn ? ` ${this.placeTurn * 90}°` : '';
    const high = plan.floating ? t(' 高さ {0}', [this.workPlaneY.toFixed(2)]) : '';
    // And when the face ran out before the cursor did. Pinning the ghost
    // to the edge in silence looks like the tool stopped working.
    const edge = plan.clamped ? t(' ・端') : '';
    // Saying so, because a ghost that quietly ignores the grid to line up
    // with a neighbour looks like the grid is broken.
    const near = plan.alignedTo ? t(' ・隣の{0}に合わせた', [plan.alignedTo]) : '';
    return `${shape} ${d}${turn}${high}${edge}${near}`;
  }

  /**
   * What to call a block of this shape. Numbered per shape, per machine, so
   * the list reads 立方体 1 / 立方体 2 / 斜面 1 rather than a wall of BLOCK.
   */
  _blockName(shape) {
    const label = t(SHAPES[shape]?.label ?? 'ブロック');
    let n = 0;
    for (const p of this.assembly.parts.values()) {
      if (p.kind === 'block' && p.label?.startsWith(label)) n++;
    }
    return `${label} ${n + 1}`;
  }

  /** The corners of one shape's ghost body. A curve has none: see `rimmed`. */
  _ghostEdges(shape, size) {
    return kept(this.ghostEdgeGeos, `${shape}|${size.join('|')}`, () => (
      new THREE.EdgesGeometry(this._ghostGeometry(shape, size), 24)));
  }

  /**
   * Show where the mirrored copy would land, if one would.
   *
   * Drawn from the same calculation the placement itself uses, so the twin
   * is a promise the editor keeps. Nothing is shown for a part on the centre
   * line, because nothing is made there either.
   */
  _hoverGhostTwin(plan) {
    const twin = this.ghostTwin;
    twin.visible = false;
    if (!this.symmetry) return;
    const mirrored = this._mirrorPlan(plan);
    if (!mirrored) return;
    twin.children[0].geometry = this.ghostWire.geometry;
    if (this.tool === TOOL.STAMP) {
      // The very ghost there is, in a mirror: a part off the shelf has a left
      // and a right to it.
      const { matrixWorld } = this.rig.root;
      this.ghost.updateMatrix();
      _m.copy(matrixWorld).multiply(_next.makeScale(-1, 1, 1)).multiply(_delta.copy(matrixWorld).invert())
        .multiply(this.ghost.matrix)
        .decompose(twin.position, twin.quaternion, twin.scale);
      twin.geometry = this.ghost.geometry;
      twin.visible = true;
      return;
    }
    const target = this.rig.nodes.get(mirrored.parentId);
    if (!target) return;

    target.group.updateMatrixWorld(true);
    _v.fromArray(mirrored.mount.pos);
    twin.position.copy(target.group.localToWorld(_v));
    twin.quaternion.copy(target.group.getWorldQuaternion(_q2))
      .multiply(_q.fromArray(mirrored.mount.rot));
    twin.geometry = this.ghost.geometry;
    twin.scale.copy(this.ghost.scale);
    if (BONE_TOOLS.has(this.tool)) twin.translateY(this.boneOpts.length / 2);
    else if (this.tool === TOOL.EQUIP) twin.translateY(EQUIP_THICKNESS / 2);
    twin.visible = true;
  }

  /**
   * Where the mirrored copy of a placement goes.
   *
   * Reflected through the MACHINE's centre line, not through whatever the
   * part happens to be attached to. The old rule negated X in the parent's
   * own frame, which is only the body's centre line when the parent is
   * itself centred — so a detail put on the left shoulder came back on the
   * same left shoulder, and the checkbox saying "左右対称" was telling the
   * truth about the wrong plane.
   *
   * It hangs the twin off the parent's own mirror image when the machine has
   * one, so the two sides ride with their own halves; otherwise off the same
   * parent, which still lands in the right place.
   *
   * Measured in whatever pose the machine is in. That is exact while it is
   * standing still, which is when placement happens — `_applyClick` puts it
   * back on its feet first.
   */
  _mirrorPlan(plan) {
    const host = this.rig.nodes.get(plan.parentId);
    if (!host) return null;
    this.rig.root.updateMatrixWorld(true);
    host.group.updateMatrixWorld(true);

    // Which parent first: working it out walks the whole rig, and it reads
    // the same scratch vectors the mirrored mount is about to live in.
    const parentId = this._mirrorHost(plan.parentId);
    const target = this.rig.nodes.get(parentId);
    if (!target) return null;
    target.group.updateMatrixWorld(true);

    // The placement, expressed in the machine's own frame.
    _m.compose(_v.fromArray(plan.mount.pos), _q.fromArray(plan.mount.rot), _s.set(1, 1, 1));
    _next.multiplyMatrices(host.group.matrixWorld, _m);
    _delta.copy(this.rig.root.matrixWorld).invert();
    _next.premultiply(_delta);
    _next.decompose(_v, _q, _s);
    if (Math.abs(_v.x) < 1e-6) return null;

    _v.x = -_v.x;
    _q.set(_q.x, -_q.y, -_q.z, _q.w);

    _next.compose(_v, _q, _s.set(1, 1, 1));
    _next.premultiply(this.rig.root.matrixWorld);
    _delta.copy(target.group.matrixWorld).invert();
    _next.premultiply(_delta);
    _next.decompose(_v, _q, _s);
    return { parentId, mount: { pos: _v.toArray(), rot: _q.toArray() } };
  }

  /**
   * The part on the other side of the machine that matches this one.
   *
   * Remembered per parent for as long as the rig lasts: the answer only
   * changes when the machine does, and working it out walks every node —
   * which the ghost was doing on every mouse move.
   */
  _mirrorHost(id) {
    const cached = this._mirrorHostCache.get(id);
    if (cached !== undefined) return cached;
    const found = this._findMirrorHost(id);
    this._mirrorHostCache.set(id, found);
    return found;
  }

  _findMirrorHost(id) {
    const part = this.assembly.get(id);
    const node = this.rig.nodes.get(id);
    if (!part || !node || id === this.assembly.rootId) return this.assembly.rootId;
    this.rig.root.updateMatrixWorld(true);
    node.group.getWorldPosition(_v);
    this.rig.root.worldToLocal(_v);
    if (Math.abs(_v.x) < 1e-4) return id;          // already on the centre line
    const want = -_v.x;
    const y = _v.y;
    const z = _v.z;

    let best = id;
    let bestD = 0.25;
    for (const [otherId, other] of this.rig.nodes) {
      if (otherId === id) continue;
      const p = this.assembly.get(otherId);
      if (!p || p.kind !== part.kind) continue;
      other.group.getWorldPosition(_v2);
      this.rig.root.worldToLocal(_v2);
      const d = Math.hypot(_v2.x - want, _v2.y - y, _v2.z - z);
      if (d < bestD) { bestD = d; best = otherId; }
    }
    return best;
  }

  /**
   * A ghost body for one shape, in the same centred unit cube the box ghost
   * uses: the very plate the block will be, whose edges are broken by the
   * metre, so there is one for every size.
   *
   * It was cut out of cells, and the block has not been drawn as cells for a
   * long time. A ball about to be placed was 5,868 little lines.
   */
  _ghostGeometry(shape, size) {
    return kept(this.ghostShapes, `${shape}|${size.join('|')}`, () => {
      const sheet = sheetFor(shape, size);
      if (!sheet) return new THREE.BoxGeometry(1, 1, 1);
      const geo = new THREE.BufferGeometry();
      // Its own copy: those numbers are every block's of this shape, and a
      // block's run 0..1 where the ghost's are centred.
      geo.setAttribute('position', new THREE.BufferAttribute(sheet.position.map((v) => v - 0.5), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(sheet.normal, 3));
      return geo;
    });
  }

  // ---------------------------------------------------------- sculpting

  /**
   * Carve whatever is under the cursor, not only what happens to be picked.
   *
   * Sculpting worked on the selected block and nothing else, so crossing
   * onto the next block did nothing at all — and the reason was invisible.
   * The cursor takes the selection with it.
   */
  _followSculptTarget() {
    if (this._press) return;                     // never mid-stroke
    const hits = _ray.intersectObjects(this.rig.pickables, false);
    const id = hits.length ? hits[0].object.userData.partId : null;
    if (!id || id === this.selected) return;
    if (this.locked.has(id) || this.hidden.has(id)) return;
    if (!this.assembly.get(id)?.vox) return;
    this.select(id);
  }

  _hoverVoxel() {
    this._followSculptTarget();
    this.hoverVoxel = null;
    const id = this.selected;
    const node = id ? this.rig.nodes.get(id) : null;
    if (!node || !node.part.vox) return;
    // What is cut is the plate, and it stays one while it is being cut. It
    // went back to bare cells at the touch of the chisel, all of it.
    const { vox } = node.part;
    if (vox.n > LIVE_MOST) this.rig.showCells(id);
    else this.rig.hideCells();

    const cell = this._voxelAt(node, this.tool === TOOL.ADD);
    if (!cell) return;
    const n = vox.n;
    const [sx, sy, sz] = node.part.size;
    this.hoverVoxel = cell;

    node.mesh.localToWorld(_v.set((cell.x + 0.5) / n, (cell.y + 0.5) / n, (cell.z + 0.5) / n));
    this.voxCursor.position.copy(_v);
    this.voxCursor.quaternion.copy(node.group.getWorldQuaternion(_q));
    const d = (this.brushRadiusCells(vox, node.part) * 2 + 1) / n;
    this.voxCursor.scale.set(d * sx, d * sy, d * sz);
    this.voxCursor.material.color.set(
      cell.grow ? 0xffd166                      // about to enlarge the block
        : this.tool === TOOL.CARVE ? 0xff6a5c
          : this.tool === TOOL.ADD ? 0x8effc9
            : this.assembly.palette.get(this.colorIndex),
    );
    this.voxCursor.visible = true;

    /*
     * And where the mirrored cut will land.
     *
     * Symmetry doubles every stroke, and until now the second half of it
     * was invisible until it had happened. Being able to see both ends of
     * a cut before making it is the difference between symmetry being
     * useful and it being a thing you switch off.
     */
    if (this.symmetry && SCULPT_TOOLS.has(this.tool) && !cell.grow) {
      const k = ['x', 'y', 'z'][this.sculptAxis];
      const m = { x: cell.x, y: cell.y, z: cell.z };
      m[k] = n - 1 - cell[k];
      if (m[k] !== cell[k]) {
        node.mesh.localToWorld(_v.set((m.x + 0.5) / n, (m.y + 0.5) / n, (m.z + 0.5) / n));
        this.voxMirror.position.copy(_v);
        this.voxMirror.quaternion.copy(this.voxCursor.quaternion);
        this.voxMirror.scale.copy(this.voxCursor.scale);
        this.voxMirror.material.color.copy(this.voxCursor.material.color);
        this.voxMirror.visible = true;
      } else this.voxMirror.visible = false;
    } else this.voxMirror.visible = false;
  }

  /**
   * Enlarge the block one step on the face the brush ran off, then work out
   * where the cursor lands on the new, bigger grid.
   * @returns {boolean} whether there is room to keep going
   */
  _growForAdd(node, grow) {
    const part = node.part;
    if (part.size[grow.axis] >= SIZE_MAX - 1e-6) {
      this.onReject?.(t('ブロックはこれ以上大きくできません（上限 {0}）', [SIZE_MAX]));
      this.hoverVoxel = null;
      return false;
    }
    if (!this.assembly.growBlock(part.id, grow.axis, grow.dir, SIZE_STEP)) return false;

    // The box, the contents, the mount and every mount on it moved, and
    // nothing else did. Putting the whole machine together again for that
    // was a fifth of a second in the middle of a stroke. It is still what
    // happens when one of them can only be moved that way.
    this.rig.refreshSize(part.id);
    const moved = [part.id, ...part.children];
    if (this.rig.rings.length || !moved.every((id) => this.rig.refreshMount(id))) this.rebuild();
    this.rig.root.updateMatrixWorld(true);
    this.refreshStats();
    this._hoverVoxel();
    return !!this.hoverVoxel;
  }

  /**
   * Brush radius in cells, at whatever resolution this block happens to be.
   *
   * Measured against a fixed metre rather than against the block. The grid
   * always spans the block it belongs to, so a fixed share of the grid is
   * not a fixed size in the world: the same slider used to cut a hole four
   * times wider on a four-metre block than on a one-metre one, on the same
   * machine, with nothing on screen to say why.
   */
  brushRadiusCells(vox, part = null) {
    const edge = Math.max(0.05, ...(part?.size ?? [BRUSH_REFERENCE]));
    const metres = (this.brushPercent / 100) * BRUSH_REFERENCE;
    return Math.max(0, Math.round((metres / edge) * vox.n));
  }

  /**
   * How big one sculpting cell is, in metres, on the selected block, or on a
   * plain one while something with no cells in it is what is selected.
   */
  cellSize() {
    const { vox, size } = this.assembly.get(this.selected) ?? {};
    return vox ? Math.max(...size) / vox.n : 1 / this.assembly.voxRes;
  }

  /**
   * Which cell the pointer is on, for the block it is over.
   *
   * For ADD it is the one in FRONT of that, which can be one past the edge of
   * the block: that is a request to grow it.
   *
   * Which way the face looks is kept as well. A flat cut and a drilled hole
   * both need it, and it is free here and expensive to work out later.
   */
  _voxelAt(node, outside) {
    const { vox } = node.part;
    const local = node.mesh.matrixWorld.clone().invert();
    const from = _ray.ray.origin.clone().applyMatrix4(local);
    const along = _ray.ray.origin.clone().add(_ray.ray.direction).applyMatrix4(local).sub(from);
    const hit = vox.firstAlong(from.toArray(), along.toArray());
    if (!hit) return null;
    const { x, y, z, axis, dir } = hit;
    this._hoverAxis = axis;
    this._hoverDir = dir;
    const cell = { x, y, z };
    if (!outside) return cell;
    const k = ['x', 'y', 'z'][axis];
    cell[k] += dir;
    if (cell[k] < 0 || cell[k] >= vox.n) cell.grow = { axis, dir };
    return cell;
  }

  /**
   * Open a sculpting stroke: one undo step per stroke, not per frame of
   * dragging, and then the first dab.
   */
  beginStroke() {
    if (!SCULPT_TOOLS.has(this.tool)) return false;
    if (this.hoverVoxel) {
      // Named after what it did and how big, so a long undo list is a list
      // of things you recognise rather than ten rows saying "削る".
      const mm = (this.brushMetres() * 100).toFixed(0);
      this.onBeforeChange(this.hoverVoxel.grow && this.tool === TOOL.ADD
        ? t('盛る（ブロック拡張）')
        : t('{0} {1}cm', [{ carve: '削る', add: '盛る', paint: '塗る' }[this.tool], mm]));
    }
    this.painting = true;
    this._lastDab = null;
    this.strokeCells = 0;
    this._applySculpt();
    return true;
  }

  /**
   * Abandon a stroke that is going wrong, without lifting the mouse.
   *
   * A carve is the slowest thing anybody does to get back, so being able to
   * stop one halfway is worth a key. It is one undo step, so undoing it is
   * exactly what stopping means.
   */
  cancelStroke() {
    if (!this.painting) return false;
    this.painting = false;
    this._lastDab = null;
    this.onCancelChange?.();
    return true;
  }

  /** The brush, in metres, which is the only unit anybody can picture. */
  brushMetres() { return (this.brushPercent / 100) * BRUSH_REFERENCE * 2; }

  /** How much of the block being carved is left, 0..1. */
  blockSolidShare() {
    const part = this.assembly.get(this.selected);
    return part?.vox ? solidShare(part.vox) : 1;
  }

  _applySculpt() {
    let id = this.selected;
    let node = id ? this.rig.nodes.get(id) : null;
    if (!node || !node.part.vox || !this.hoverVoxel) return;

    // Adding past the edge enlarges the block rather than doing nothing.
    if (this.hoverVoxel.grow && this.tool === TOOL.ADD) {
      if (!this._growForAdd(node, this.hoverVoxel.grow)) return;
      id = this.selected;
      node = this.rig.nodes.get(id);
      if (!node || !this.hoverVoxel || this.hoverVoxel.grow) return;
    }

    const here = this.hoverVoxel;
    const vox = node.part.vox;
    const r = this.brushRadiusCells(vox, node.part);
    let changed = false;

    const value = this.tool === TOOL.CARVE ? 0
      : this.tool === TOOL.ADD ? this.colorIndex + 1 : this.colorIndex;
    const dab = (c) => {
      if (this.tool === TOOL.PAINT) {
        return vox.paint(c.x, c.y, c.z, r, this.colorIndex, this.brushRound);
      }
      return this.brushRound
        ? vox.ball(c.x, c.y, c.z, r, value)
        : vox.brush(c.x, c.y, c.z, r, value);
    };
    /** The same dab reflected, when symmetry is on. */
    const mirror = (c) => {
      const m = { ...c };
      const k = ['x', 'y', 'z'][this.sculptAxis];
      m[k] = vox.n - 1 - c[k];
      return m;
    };

    /*
     * Every cell between the last dab and this one.
     *
     * A dab lands where the pointer was when the frame ran, so a quick drag
     * used to leave a row of separate holes with the block still solid
     * between them — and the faster you worked the worse it looked, which
     * is exactly backwards.
     */
    const path = this._lastDab && !here.grow
      ? lineCells(this._lastDab, here)
      : [here];
    for (const c of path) {
      if (dab(c)) changed = true;
      if (this.symmetry) {
        const m = mirror(c);
        if (m[['x', 'y', 'z'][this.sculptAxis]] !== c[['x', 'y', 'z'][this.sculptAxis]]
          && dab(m)) changed = true;
      }
    }
    this._lastDab = { x: here.x, y: here.y, z: here.z };

    if (!changed) return;
    this.strokeCells += path.length;

    // Never let a block be carved out of existence — an invisible mount
    // point is confusing rather than clever. It says so now, rather than
    // quietly putting a cell back and leaving you wondering.
    this._guardEmpty(vox);

    this.rig.refreshBlock(node.part.id);
  }

  /**
   * The cuts a brush cannot make, each in one go.
   *
   * All four are things people were doing by hand with a round brush and
   * patience: filling a patch, taking the steps off a surface, squaring one
   * off, and drilling through. Each is one undo step.
   *
   * @param {'fill'|'smooth'|'flatten'|'drill'} what
   */
  sculptOnce(what) {
    const node = this.selected ? this.rig.nodes.get(this.selected) : null;
    if (!node?.part.vox || !this.hoverVoxel || this.hoverVoxel.grow) return false;
    const vox = node.part.vox;
    const { x, y, z } = this.hoverVoxel;
    const r = Math.max(1, this.brushRadiusCells(vox, node.part));
    const label = {
      fill: t('塗りつぶし'), smooth: t('ならす'), flatten: t('平らに'), drill: t('穴をあける'),
    }[what];
    if (!label) return false;
    this.onBeforeChange(label);

    let changed = 0;
    if (what === 'fill') changed = fillRegion(vox, x, y, z, this.colorIndex);
    else if (what === 'smooth') changed = smoothCells(vox, x, y, z, r, this.colorIndex);
    else {
      // Along whichever way the face you clicked is pointing, which is the
      // direction anybody drilling or flattening actually means.
      const axis = this._hoverAxis ?? 2;
      const dir = this._hoverDir ?? 1;
      changed = what === 'drill'
        ? drillThrough(vox, x, y, z, r, axis)
        : flattenCells(vox, x, y, z, r, axis, dir);
    }
    if (!changed) { this.onCancelChange?.(); return false; }
    // What was done last, so doing it again is a key rather than a trip
    // back to the panel. Carving a row of identical holes is common.
    this._lastCut = what;
    this._guardEmpty(vox);
    this.rig.refreshBlock(node.part.id);
    this.refreshStats();
    return true;
  }

  /** The same one-off cut again, wherever the cursor is now. */
  repeatCut() {
    return this._lastCut ? this.sculptOnce(this._lastCut) : false;
  }

  /**
   * Is the brush wider than the thing it is cutting into?
   *
   * A brush bigger than the block takes the whole block out in one dab and
   * leaves the single cell the guard puts back — which looks like the tool
   * broke rather than like a brush that was too big.
   */
  brushTooBig() {
    const part = this.assembly.get(this.selected);
    if (!part?.vox) return false;
    return this.brushMetres() > Math.min(...part.size) * 1.1;
  }

  /** Put the block back to the shape it was cut from. */
  resetBlock() {
    const node = this.selected ? this.rig.nodes.get(this.selected) : null;
    if (!node?.part.vox) return false;
    this.onBeforeChange(t('加工を取り消す'));
    resetToShape(node.part);
    this.rig.refreshBlock(node.part.id);
    this.refreshStats();
    return true;
  }

  /**
   * The colour under the cursor, so a shade can be matched without hunting.
   *
   * One CELL of the selected block, which is what the sculpt eyedropper
   * means. When there is no block being sculpted the question still has an
   * answer — the colour of whatever the cursor is over — so it falls back
   * to the part picker rather than returning nothing, which is what it did
   * for everyone working in assemble mode.
   */
  pickColorUnderCursor() {
    const node = this.selected ? this.rig.nodes.get(this.selected) : null;
    if (node?.part.vox && this.hoverVoxel) {
      const { x, y, z } = this.hoverVoxel;
      const v = node.part.vox.get(x, y, z);
      if (v > 0) return v - 1;
    }
    const c = this.pickPartColorUnderCursor();
    return typeof c === 'number' && c >= 0 ? c : -1;
  }

  /** Never let a block be carved out of existence. */
  _guardEmpty(vox) {
    if (vox.solid > 0) return;
    const c = Math.floor(vox.n / 2);
    vox.set(c, c, c, this.colorIndex + 1);
    this.onHint?.(t('ブロックが消えないよう、中心を1マス残しました'));
  }

  // ---------------------------------------------------------- click

  /**
   * The brush, in one place, so everything that changes it also says so.
   *
   * Resizing with the bracket keys used to move a slider nobody was looking
   * at, on a cursor that only redrew when the mouse next moved — so the
   * feedback for a keypress was nothing at all.
   */
  setBrush(percent) {
    const v = Math.max(1, Math.min(25, Math.round(percent)));
    if (v === this.brushPercent) return this;
    this.brushPercent = v;
    this.brushFor[this.tool] = v;
    this.onBrush?.(v, this.brushMetres());
    this._hoverVoxel();
    return this;
  }

  setTool(tool) {
    // Carving wants a wide brush and painting a fine one. One shared number
    // meant resetting the slider every time the tool changed.
    if (SCULPT_TOOLS.has(tool) && this.brushFor[tool] !== undefined) {
      this.brushPercent = this.brushFor[tool];
      this.onBrush?.(this.brushPercent, this.brushMetres());
    }
    this.tool = tool;
    this.voxCursor.visible = false;
    if (this.voxMirror) this.voxMirror.visible = false;
    this.ghost.visible = false;
    this.placeTurn = 0;
    if (SCULPT_TOOLS.has(tool) && !this.selected) this.select(this.assembly.rootId);
    this._syncCameraButtons();
    this._syncSelectionVisuals();
    // Arming a tool and being shown nothing until the mouse happens to move
    // reads as "that did not work". The ray from the last known cursor
    // position is still good, so answer with it now. A finger has no last
    // position: it was on the button that armed the tool.
    if (this.touch) this._hideGhost(); else this._hover();
  }

  /**
   * Turn the part about to be placed a quarter turn about the face it lands
   * on. Four presses come back where it started.
   */
  turnPlacement(dir = 1) {
    this.placeTurn = (((this.placeTurn + dir) % 4) + 4) % 4;
    this._hover();
    return this.placeTurn;
  }

  /** Raise or lower the plane that free-floating parts land on. */
  liftWorkPlane(delta) {
    const step = this.snap ? SIZE_STEP : 0.05;
    this.workPlaneY = Math.min(PLANE_MAX, Math.max(0, this.workPlaneY + delta * step));
    this._hover();
    this.onWorkPlane(this.workPlaneY);
    return this.workPlaneY;
  }

  /**
   * Take the shape, size and colour of the part under the cursor into the
   * armed tool, so the next one matches without hunting three sliders.
   */
  pickUnderCursor() {
    const hits = _ray.intersectObjects(this.rig.pickables, false);
    const part = hits.length ? this.assembly.get(hits[0].object.userData.partId) : null;
    if (!part) return null;
    if (part.kind === 'block' || part.kind === 'core') {
      this.newBlockSize = [...(part.size ?? [1, 1, 1])];
      this.newBlockShape = part.shape ?? SHAPE_DEFAULT;
      const c = part.vox?.dominantColor?.();
      if (typeof c === 'number' && c >= 0) this.colorIndex = c;
    } else if (part.kind === 'equip') {
      this.equipType = part.equipType;
      this.newEquipSize = part.size?.[0] ?? this.newEquipSize;
    } else if (part.kind === 'bone') {
      this.boneOpts = { ...this.boneOpts, length: part.length, radius: part.radius };
      this.temper = temperOf(this.assembly, part) ?? this.temper;
    }
    this._hover();
    return part;
  }

  /**
   * Put a part on the selected one, without a pointer.
   *
   * Every other verb in the editor is on a key — move, rotate, delete,
   * connect, undo, copy — and placement was the one that could only be
   * reached by aiming a mouse at a pixel. This puts it on the chosen face
   * of whatever is selected, which the parts list can pick with the
   * keyboard alone.
   *
   * @param {number} face 0..5, +X -X +Y -Y +Z -Z. The top by default.
   */
  placeOnSelected(face = 2) {
    this._remember(() => this.placeOnSelected(face));
    if (!PART_TOOLS.has(this.tool)) return null;
    const parentId = this.selected ?? this.assembly.rootId;
    const parent = this.assembly.get(parentId);
    if (!parent || parent.kind === 'bone') return null;

    const forBone = BONE_TOOLS.has(this.tool);
    const forEquip = this.tool === TOOL.EQUIP;
    const d = this.newEquipSize;
    const size = forBone ? [0.4, 0.4, 0.4]
      : forEquip ? [d, EQUIP_THICKNESS, d]
        : (this.tool === TOOL.STAMP ? this.stampSize : this.newBlockSize);

    // Dead centre of the face: with no cursor there is no "where on it",
    // and the middle is the answer somebody can then nudge with the arrow
    // keys, which already work.
    this.pendingPlacement = this._planOnFace(
      parentId, parent, face, size, forBone || forEquip, _v.set(0, 0, 0),
    );
    if (this.tool === TOOL.STAMP) this._hang(this.pendingPlacement);
    const made = this._applyClick(false);
    this.pendingPlacement = null;
    return made;
  }

  /** Delete whatever the cursor is over, without leaving the tool. */
  deleteUnderCursor() {
    const hits = _ray.intersectObjects(this.rig.pickables, false);
    const id = hits.length ? hits[0].object.userData.partId : null;
    if (!id || id === this.assembly.rootId) return false;
    this.select(id);
    return this.deleteSelected();
  }

  /**
   * Put another part down, once the cursor has moved off the last one.
   *
   * The whole drag is one undo step. Twenty blocks laid along an arm used to
   * be twenty presses of Ctrl+Z, and since every entry is a whole snapshot
   * of the machine, three such arms were enough to push the start of the
   * session off the end of the history.
   */
  _layAlong() {
    const plan = this.pendingPlacement;
    if (!plan) return;
    const key = `${plan.parentId}:${plan.mount.pos.map((n) => n.toFixed(3)).join(',')}`;
    // Anywhere in this drag, not just the last: a hand that wavered went
    // back over its own row and laid a second one inside the first.
    if (this._spots.has(key)) return;
    this._spots.add(key);
    if (!this._press.laid) this.onGesture(true);
    this._press.laid++;
    const made = this._applyClick(false, { keepLane: true });
    // The first one fixes the lane: everything else in this drag goes on
    // the same face of the same part, however far the cursor travels.
    if (!this._lane) {
      this._lane = plan.floating
        ? { floating: true }
        : { parentId: plan.parentId, face: plan.mount.face, mount: plan.mount };
    }
    if (made) for (const id of made) this._laid.add(id);
  }

  _applyClick(additive = false, { keepLane = false } = {}) {
    if (PART_TOOLS.has(this.tool)) {
      const plan = this.pendingPlacement ?? this.proposePlacement();
      if (!plan) return null;
      if (this.tool === TOOL.STAMP && !this.stampSource) return null;
      // Room on the machine at all, before anything about what it is.
      // Symmetry lays two, and a stamp lays a whole subtree, so what gets
      // asked for is what is actually about to be placed.
      const twins = this.symmetry ? 2 : 1;
      const want = this.tool === TOOL.STAMP
        ? times(this.stampSource.usage(), this._mirrorPlan(plan) ? twins : 1)
        : {
          block: this.tool === TOOL.BLOCK ? twins : 0,
          bone: (this.tool !== TOOL.BLOCK && this.tool !== TOOL.EQUIP) ? twins : 0,
          equip: this.tool === TOOL.EQUIP ? twins : 0,
          // Each block brings a whole grid with it, at whatever resolution
          // the build is set to.
          voxel: this.tool === TOOL.BLOCK ? twins * this.assembly.voxRes ** 3 : 0,
        };
      const full = this._overBudget(want);
      if (full) { this._sayFull(full); return null; }
      if (this.tool === TOOL.EQUIP) {
        const blocked = this.assembly.blockedBy(this.equipType);
        if (blocked) { this._sayBlocked(this.equipType, blocked); return null; }
      }
      // On its feet before anything is measured against the machine as a
      // whole. The walk preview poses the rig, and a rebuild drops the pose
      // anyway, so nothing is lost by putting it back first — and the
      // mirrored twin is worked out in the machine's frame.
      if (this.previewMotion) this._restPose();
      const twinPlan = this.symmetry ? this._mirrorPlan(plan) : null;

      this.onBeforeChange(this._changeLabel());

      let added;
      if (this.tool === TOOL.STAMP) {
        if (plan.left !== undefined && handed(this.stampPart)) this._turnOver(plan.left);
        added = this.assembly.graft(this.stampSource, plan.parentId, plan.mount);
        // Whatever plates there was no room for are not on it, and it looks
        // exactly as if they were.
        const short = added ? this.stampSource.size - this._within(added.id).length : 0;
        if (short > 0) this.onReject?.(t('これ以上は付けられない装備プレートが {0} 枚あり、付いていません', [short]));
      } else if (this.tool === TOOL.EQUIP) {
        added = this.assembly.addEquip(plan.parentId, plan.mount, this.equipType, {
          size: this.newEquipSize,
        });
      } else if (this.tool === TOOL.BLOCK) {
        added = this.assembly.addBlock(plan.parentId, plan.mount, this.colorIndex, {
          size: plan.size, shape: this.newBlockShape,
          // Named after its shape, and numbered.
          //
          // Every block anybody placed was called BLOCK, so a machine with a
          // hundred of them had a hundred identical rows in the list that is
          // there precisely so you can pick the ones you cannot see. The
          // preset parts have had real names all along.
          label: this._blockName(this.newBlockShape),
        });
      } else {
        added = this.assembly.addBone(
          plan.parentId, plan.mount, this.tool, this._newJoint(this.tool, plan.parentId),
        );
      }
      if (!added) return null;
      // Where "back to the one I just put down" points.
      this._lastPlaced = added.id;
      const made = [added.id];
      if (twinPlan) {
        const twin = this._mirror(added, twinPlan);
        if (twin) made.push(twin.id);
      }
      this.rebuild();
      this._fitNewRings(made);
      // A row selects as a row. Laying twenty parts and being handed the
      // last one leaves no way to colour them, move them or take them back
      // out again without picking through them by hand.
      this.select(keepLane ? [...this._laid, ...made] : made);
      return made;
    }

    // SELECT: pick a part, shift to add or remove
    const hits = _ray.intersectObjects(this.rig.pickables, false);
    if (hits.length) this.select(this._pickFrom(hits, additive), additive);
    else if (!additive) this.select(null);
    return null;
  }

  /**
   * What the undo entry for this placement should say.
   *
   * Twenty entries all reading "配置" tell you nothing about how far back
   * you have gone, which is the one thing the label is for.
   */
  /**
   * Which budget this placement would break, if any.
   *
   * Returns the kind that has no room rather than a boolean, so whoever
   * asked can say WHICH thing there is no more room for. "Cannot place" on
   * its own is the worst kind of no.
   *
   * @param {{block:number, bone:number, equip:number}} want
   */
  _overBudget(want) {
    const used = this.assembly.usage();
    for (const kind of ['block', 'bone', 'equip', 'voxel']) {
      if (!want[kind]) continue;
      if (used[kind] + want[kind] > BUDGET[kind]) return kind;
    }
    return null;
  }

  /**
   * Is there room for this many more of these, and everything on them?
   *
   * Only putting a part down asked. Ten rings of twelve torsos went on
   * without a word, and a machine of 1,075 blocks saves perfectly well: it
   * is opening it again that is refused, and by then it is the only copy.
   *
   * @param {string[]} ids @param {number} [copies]
   */
  _roomFor(ids, copies = 1) {
    const all = ids.map((id) => this.assembly.usage(id));
    return this._room(all, copies);
  }

  /** @returns {boolean} and says so when there is not */
  _room(usages, copies = 1) {
    const want = { block: 0, bone: 0, equip: 0, voxel: 0 };
    for (const one of usages) for (const k of Object.keys(want)) want[k] += (one[k] ?? 0) * copies;
    const full = this._overBudget(want);
    if (full) this._sayFull(full);
    return !full;
  }

  /** What a clipping would add, without putting it together. */
  _clippingUse({ json }) {
    const kinds = (json?.parts ?? []).map((p) => (p.kind === 'bone' || p.kind === 'equip' ? p.kind : 'block'));
    const n = (k) => kinds.filter((x) => x === k).length;
    return {
      block: n('block'), bone: n('bone'), equip: n('equip'), voxel: n('block') * this.assembly.voxRes ** 3,
    };
  }

  _sayFull(kind) {
    this.onReject?.(
      t('{0}は{1}個までです。どれかを外してください', [t(BUDGET_LABEL[kind]), BUDGET[kind]]),
      [],
    );
  }

  /** Why a plate of this kind cannot go on, and which ones are in its way. */
  _sayBlocked(type, blocked) {
    const label = t(EQUIP_META[type].label);
    const why = {
      unique: () => t('{0}は1枚しか付けられません', [label]),
      rack: () => t('武器は{0}枚までです。どれかを外してください', [WEAPON_SLOTS]),
      same: () => t('同じ武器は{0}枚までです', [WEAPON_SAME_MAX]),
      budget: () => t('{0}は{1}個までです', [t(BUDGET_LABEL.equip), BUDGET.equip]),
    }[blocked]?.() ?? t('{0}は{1}と一緒には付けられません', [
      label, t(EQUIP_META[blocked]?.label ?? blocked),
    ]);
    // Which plates it means, so "take one off" has somewhere to point.
    const blame = blocked === 'rack'
      ? this.assembly.equips()
        .filter((e) => EQUIP_META[e.equipType]?.category === 'weapon')
        .map((e) => e.id)
      : this.assembly.equips()
        .filter((e) => e.equipType === (
          blocked === 'unique' || blocked === 'same' ? type : blocked))
        .map((e) => e.id);
    this.onReject?.(why, blame);
  }

  _changeLabel() {
    if (this.tool === TOOL.STAMP) return t('パーツ配置');
    if (this.tool === TOOL.EQUIP) return t('配置 {0}', [t(EQUIP_META[this.equipType]?.label ?? '')]);
    if (BONE_TOOLS.has(this.tool)) return t('ボーン配置');
    // With where, not just what. Twenty rows reading "配置 立方体" say
    // nothing about which of the twenty a press of Ctrl+Z is about to take
    // back; the parent it went on is the part somebody remembers.
    const host = this.assembly.get(this.pendingPlacement?.parentId);
    const where = host?.label ? ` @${t(host.label)}` : '';
    return t('配置 {0}{1}', [t(SHAPES[this.newBlockShape]?.label ?? ''), where]);
  }

  /**
   * Which part a click on this ray means.
   *
   * The nearest hit, EXCEPT when it is already the selected one — then it is
   * whatever is behind it, and clicking again keeps going deeper before
   * coming back round to the front.
   *
   * Without this, a part that something else encloses can never be selected
   * at all: a raycast only ever returns what is in front, and a well-built
   * machine hides its core inside a hull on purpose. Cycling costs nothing
   * when there is only one thing under the cursor, which is most clicks.
   */
  _pickFrom(hits, additive) {
    const order = [];
    for (const hit of hits) {
      const id = hit.object.userData.partId;
      // Locked and hidden parts are not in the conversation.
      if (this.locked.has(id) || this.hidden.has(id)) continue;
      if (id && !order.includes(id)) order.push(id);
    }
    if (order.length < 2 || additive) return order[0];
    const at = order.indexOf(this.selected);
    return at < 0 ? order[0] : order[(at + 1) % order.length];
  }

  /**
   * Put the camera on the selection, or on the whole machine when nothing is
   * selected. Needed the moment a part can be selected without being
   * visible — otherwise the panel says you have it and the screen does not
   * show you where.
   */
  /** Put the camera back on the whole machine. */
  frameAll() { this._frameCamera(); return this; }

  frameSelection() {
    const parts = this.selectedParts();
    if (!parts.length) { this._frameCamera(); return this; }

    this.rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const part of parts) {
      const node = this.rig.nodes.get(part.id);
      if (!node) continue;
      // The part itself, not its children: framing a shoulder should not
      // pull the camera back far enough to hold the whole arm.
      box.expandByObject(node.mesh ?? node.joint ?? node.group);
    }
    if (box.isEmpty()) { this._frameCamera(); return this; }

    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(0.5, box.getSize(new THREE.Vector3()).length() * 0.5);
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0.68, 0.46, 0.86);
    dir.normalize();
    this.controls.target.copy(c);
    this.camera.position.copy(c).addScaledVector(dir, r * 3.2 + 1.2);
    this.controls.update();
    return this;
  }

  /**
   * Mirror a part, and what is on it, across the MACHINE's centre line.
   *
   * `plan` is the mirrored mount worked out by `_mirrorPlan` before the
   * original went down, so the twin lands exactly where the preview said it
   * would rather than on a second, slightly different calculation.
   */
  _mirror(part, plan = null) {
    const mirrored = plan ?? this._mirrorPlan({
      parentId: part.parent, mount: part.mount, size: part.size ?? [1, 1, 1],
    });
    if (!mirrored) return null;
    const { mount } = mirrored;
    const parentId = this.assembly.get(mirrored.parentId) ? mirrored.parentId : part.parent;

    // All of it: an arm is a shoulder with twenty things on it.
    const doc = reflect(this.assembly.extract(part.id));
    const twin = this.assembly.graft(doc, parentId, mount);
    if (!twin) return null;
    this._renumber(twin.id);
    this._sayShort(this._within(part.id).length - this._within(twin.id).length);
    return twin;
  }

  /** A copy of something that was only ever numbered is numbered again. */
  _renumber(root) {
    for (const id of this._within(root)) {
      const p = this.assembly.get(id);
      const kind = t(SHAPES[p.shape]?.label ?? '');
      if (p.vox && kind && p.label?.startsWith(`${kind} `)) p.label = this._blockName(p.shape);
    }
  }

  /**
   * A plate there may only be one of is not copied, and neither is one more
   * gun than a machine may carry.
   */
  _sayShort(n) {
    if (n > 0) this.onReject?.(t('これ以上は付けられない装備プレートが {0} 枚あり、写しには付いていません', [n]));
  }

  /** A part and everything hanging off it, by id. */
  _within(id) {
    const out = [];
    this.assembly.walk((p) => { out.push(p.id); }, id);
    return out;
  }

  // ---------------------------------------------------------- frame

  enter() {
    this.active = true;
    this.workPlaneY = 0;
    this.placeTurn = 0;
    this.gizmo.enabled = true;
    this.controls.connect();
    this._syncCameraButtons();
    this._syncSelectionVisuals();
  }

  exit() {
    if (this.previewMotion) this.setPreviewMotion(false);
    this.active = false;
    this.painting = false;
    clearTimeout(this._press?.timer);
    this._press = null;
    this._fingers.clear();
    // Two editors share one canvas with the title screen and the arena, so
    // the inactive one must stop listening or its gizmo and orbit controls
    // fight whatever is on screen for the mouse.
    this.gizmo.detach();
    this.gizmo.enabled = false;
    this.controls.enabled = false;
    // Off the canvas entirely, not merely ignoring what it hears. `enabled`
    // is one assignment away from coming back — the camera-button sync used
    // to do exactly that — and a listener that is not attached cannot.
    this.controls.disconnect();
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this._size = [w, h];
    this.setCovered(this._covered);
  }

  /**
   * How much of each side a panel is standing on, in pixels.
   *
   * On a phone a panel is half the screen, and the machine was behind it. The
   * picture slides over into what is left, by the same trick the fight uses:
   * nothing about the view changes but where on the glass it is.
   */
  setCovered({ left = 0, right = 0, bottom = 0 } = {}) {
    this._covered = { left, right, bottom };
    const [w, h] = this._size ?? [1, 1];
    if (left || right || bottom) {
      this.camera.setViewOffset(w, h, (right - left) / 2, bottom / 2, w, h);
    } else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    return this;
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    this.controls.update();

    if (this.painting) this._applySculpt();
    else if (!SCULPT_TOOLS.has(this.tool)) this.rig.hideCells();

    // Mounts change under the builder's hands — a drag, an arrow key, a
    // typed position, an undo — and a ring is positioned from its plate's
    // mount. Re-deriving it here means the line never has to be told: it is
    // simply always where the plate is.
    this.rig.syncRings();
    this.rig.updateRollers(dt);

    if (this.previewMotion && this.animator) {
      // Fake a walk so gaits can be judged without leaving the editor.
      const speed = 6.5;
      _v.set(0, 0, speed);
      this.animator.update({
        dt, speed, planarSpeed: speed, grounded: 1, airborne: 0,
        velocity: _v, bodyQ: _level,
        aimDir: null, locked: 0, thrust: 0.25, jerk: 0,
      });
      this.rig.root.position.set(0, this.groundOffset, 0);
      this.rig.root.quaternion.identity();
      this.animator.applyBodyCarriage(this.rig.root);
    } else if (this.animator) {
      // Idle: settle to rest so the silhouette is honest — except that a
      // moving bone that is selected runs, because every slider in that
      // panel is meaningless until you can see what it does.
      //
      // Only the bones being worked on, unless the panel says otherwise: a
      // machine where every bone is running at once tells you nothing about
      // the one you are tuning.
      const moving = this.selectedParts().filter(
        (p) => p.kind === 'bone'
          && (p.boneType === 'custom' || p.boneType === BONE.WEAPON || p.link?.to),
      );
      // Rebuilt only when the answer can have changed: this runs 60 times a
      // second for as long as the panel is open.
      let live = null;
      if (moving.length) {
        const key = `${this.bonePreview.solo}|${this.assembly.parts.size}`
          + `|${moving.map((p) => p.id).join(',')}`;
        if (this._liveKey !== key) {
          this._liveKey = key;
          this._liveSet = new Set(this._previewIds(moving));
        }
        live = this._liveSet;
      }
      const k = 1 - Math.pow(0.001, dt);
      for (const j of this.rig.joints) {
        if (live?.has(j.part.id)) continue;
        j.joint.quaternion.slerp(_q.identity(), k);
      }
      this.rig.easeShoulders(k);
      if (live) this.animator.previewBones(dt, this._previewSignals(), live);
      this.rig.root.position.y = this.groundOffset;
      this.rig.root.rotation.set(0, 0, 0);
    }

    if (this.selection.size && !this.gizmo.dragging) this._syncSelectionVisualsDuringDrag();

    const pulse = Math.sin(this.time * 3.4) * 0.5 + 0.5;
    this.ghost.material.opacity = 0.14 + pulse * 0.12;
  }

  render() {
    // The workbench gets bloom and the antialiased target too. It shows the
    // same machines the arena does, and a plate that glows in the fight but
    // not while you are fitting it is a plate you cannot judge.
    if (this.post) {
      this.post.set({ chroma: 0, lines: 0, noise: 0, flash: 0 }, 0);
      this.post.render(this.scene, this.camera);
      return;
    }
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.deck?.dispose();
    this.armStamp(null);
    for (const cache of [this.ghostShapes, this.ghostEdgeGeos]) {
      for (const geo of cache.values()) geo.dispose();
      cache.clear();
    }
    this.ghostBox.dispose();
    for (const l of [this.jointArc, this.jointAxis, this.jointFar]) {
      l.geometry.dispose();
      l.material.dispose();
    }
    this.canvas.removeEventListener('wheel', this._wheel, { capture: true });
    this.canvas.removeEventListener('pointerleave', this._leave);
    this.canvas.removeEventListener('pointermove', this._move);
    this.canvas.removeEventListener('pointerdown', this._down);
    this.canvas.removeEventListener('contextmenu', this._context);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._lost);
    window.removeEventListener('keydown', this._key);
    // three r169's TransformControls.dispose() still calls this.traverse(),
    // but the class no longer extends Object3D — the visual moved to
    // getHelper(). Disconnect, then dispose the helper's resources by hand.
    this.gizmo.detach();
    this.gizmo.disconnect();
    const helper = this.gizmo.getHelper ? this.gizmo.getHelper() : this.gizmo;
    helper.removeFromParent();
    helper.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    this.linkLines.geometry.dispose();
    this.linkLines.material.dispose();
    this.outlineGeo.dispose();
    this.boxEdges.dispose();
    for (const g of this.ghostEdgeGeos.values()) g.dispose();
    this.ghostEdgeGeos.clear();
    this.planeMark.geometry.dispose();
    this.planeMark.material.dispose();
    this.planeDrop.geometry.dispose();
    this.planeDrop.material.dispose();
    this.hostOutline.material.dispose();
    this.outlineMat.dispose();
    this.anchorMat.dispose();
    this.controls.dispose();
  }
}
