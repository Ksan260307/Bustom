package app.blostom.game;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Rect;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The game, in one web view the size of the whole screen.
 *
 * Everything it shows is inside the app. The page is given an https address of
 * its own, because a page opened as a file may not load modules, and every
 * request to that address is answered from the app's own files.
 *
 * The page's half of this is src/platform/android.js.
 */
public class MainActivity extends Activity {
    /** Kept by Google for exactly this, so it is nobody's web site. */
    private static final String HOST = "appassets.androidplatform.net";
    /** The oldest web view that can read the game: what it is built for came in with this one. */
    private static final int OLDEST_VIEW = 94;
    private static final int PICK = 1, KEEP = 2;
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d+)-(\\d*)"), CHROME = Pattern.compile("Chrome/(\\d+)");
    private static final Map<String, String> KINDS = new HashMap<>();
    static {
        String[] all = { "html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json", "webmanifest", "application/manifest+json", "svg", "image/svg+xml",
            "png", "image/png", "jpg", "image/jpeg", "webp", "image/webp", "ogg", "audio/ogg", "mp3", "audio/mpeg", "wav", "audio/wav", "woff2", "font/woff2", "glb", "model/gltf-binary", "wasm", "application/wasm" };
        for (int i = 0; i < all.length; i += 2) KINDS.put(all[i], all[i + 1]);
    }

    private WebView web;
    private ValueCallback<Uri[]> picked;
    private byte[] keeping;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {            // the picture goes round the camera hole; the page keeps its buttons out of it
            WindowManager.LayoutParams p = w.getAttributes();
            p.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30 ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(p);
        }
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ground));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Shell(), "blostomShell");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Asking());
        // A stick held at the edge of the glass is not the phone's own swipe back.
        if (Build.VERSION.SDK_INT >= 29) web.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) ->
            v.setSystemGestureExclusionRects(Collections.singletonList(new Rect(0, 0, r - l, b - t))));
        setContentView(web);
        whole();

        Matcher age = CHROME.matcher(s.getUserAgentString());
        if (age.find() && Integer.parseInt(age.group(1)) < OLDEST_VIEW) {
            new AlertDialog.Builder(this).setMessage(R.string.old_view).setPositiveButton(android.R.string.ok, null).setOnDismissListener(d -> finish()).show();
            return;
        }
        web.loadUrl("https://" + HOST + "/index.html");
    }

    /** No bars. A swipe from the edge shows them for a moment. */
    @SuppressWarnings("deprecation") private void whole() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars == null) return;
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    @Override public void onWindowFocusChanged(boolean on) { super.onWindowFocusChanged(on); if (on) whole(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    /** The page goes back a step. On its front page there is none, and the app steps aside as it is. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.goBack&&goBack())", said -> { if (!"true".equals(said)) moveTaskToBack(true); });
    }

    @Override protected void onActivityResult(int which, int how, Intent what) {
        Uri at = how == RESULT_OK && what != null ? what.getData() : null;
        if (which == PICK && picked != null) {
            picked.onReceiveValue(at == null ? null : new Uri[] { at });
            picked = null;
        } else if (which == KEEP) {
            if (at != null && keeping != null) write(at, keeping);
            keeping = null;
        }
    }

    private boolean write(Uri at, byte[] what) {
        try (OutputStream out = getContentResolver().openOutputStream(at)) {
            out.write(what);
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    // ---- the page's files ----

    private final class Pages extends WebViewClient {
        /** The page is the whole of it: nothing in the game leads anywhere else. */
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest ask) { return !HOST.equals(ask.getUrl().getHost()); }

        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest ask) {
            if (!HOST.equals(ask.getUrl().getHost())) return null;
            String name = ask.getUrl().getPath(), kind = KINDS.get(name.substring(name.lastIndexOf('.') + 1));
            Map<String, String> head = new HashMap<>();
            head.put("Cache-Control", "no-cache");
            head.put("Accept-Ranges", "bytes");
            InputStream in;
            long size;
            try {
                in = getAssets().open("www" + name);
                size = in.available();
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", head, new ByteArrayInputStream(new byte[0]));
            }
            if (kind == null) kind = "application/octet-stream";
            String letters = kind.startsWith("text/") || kind.contains("json") ? "utf-8" : null;
            // Music is asked for a piece at a time, and to go round it has to be able to ask for the beginning again.
            String asked = ask.getRequestHeaders().get("Range");
            Matcher part = RANGE.matcher(asked == null ? "" : asked);
            if (!part.matches()) return new WebResourceResponse(kind, letters, 200, "OK", head, in);
            long from = Long.parseLong(part.group(1)), to = part.group(2).isEmpty() ? size - 1 : Math.min(size - 1, Long.parseLong(part.group(2)));
            if (from > to) {
                head.put("Content-Range", "bytes */" + size);
                return new WebResourceResponse(kind, letters, 416, "Range Not Satisfiable", head, new ByteArrayInputStream(new byte[0]));
            }
            head.put("Content-Range", "bytes " + from + "-" + to + "/" + size);
            // From the top all the same: the web view goes to the place it asked for by itself. It does not stop by itself.
            return new WebResourceResponse(kind, letters, 206, "Partial Content", head, new Until(in, to + 1));
        }

        /** Android may take the page's process away to get its memory. The machine on the bench is in the draft. */
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail why) {
            recreate();
            return true;
        }
    }

    /** A file, as far as this byte of it and no further. */
    private static final class Until extends FilterInputStream {
        private long left;
        Until(InputStream in, long end) { super(in); left = end; }
        @Override public int read() throws IOException {
            int got = left > 0 ? in.read() : -1;
            if (got >= 0) left--;
            return got;
        }
        @Override public int read(byte[] to, int at, int most) throws IOException {
            if (left <= 0) return -1;
            int got = in.read(to, at, (int) Math.min(most, left));
            if (got > 0) left -= got;
            return got;
        }
        @Override public long skip(long far) throws IOException {
            long went = in.skip(Math.min(far, left));
            left -= went;
            return went;
        }
        @Override public int available() throws IOException { return (int) Math.min(left, in.available()); }
    }

    // ---- what the page asks the phone for ----

    private final class Asking extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> give, FileChooserParams want) {
            if (picked != null) picked.onReceiveValue(null);
            picked = give;
            boolean picture = true;
            for (String kind : want.getAcceptTypes()) picture &= kind.startsWith("image/");
            try {
                startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(picture ? "image/*" : "*/*"), PICK);
            } catch (ActivityNotFoundException e) {
                picked = null;
                return false;
            }
            return true;
        }
    }

    private final class Shell {
        @JavascriptInterface public void copy(String text) {
            runOnUiThread(() -> ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("BLOSTOM", text)));
        }

        /** @return saved, asked (the phone is asking where to put it) or failed */
        @JavascriptInterface public String save(String name, String kind, String letters) {
            byte[] what = Base64.decode(letters, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT < 29) {         // before this an app could not put a file in Downloads without being let at all of them
                runOnUiThread(() -> {
                    keeping = what;
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(kind).putExtra(Intent.EXTRA_TITLE, name), KEEP);
                });
                return "asked";
            }
            ContentValues row = new ContentValues();
            row.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            row.put(MediaStore.MediaColumns.MIME_TYPE, kind);
            try {
                Uri at = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, row);
                if (at != null && write(at, what)) return "saved";
                if (at != null) getContentResolver().delete(at, null, null);
            } catch (RuntimeException e) { /* said below */ }
            return "failed";
        }
    }
}
