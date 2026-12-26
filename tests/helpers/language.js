/*
 * The tests read the Japanese, which is what the source is written in.
 *
 * From Node 21 there is a `navigator`, and it says what language the machine
 * running it is in, so what the screens said depended on whose machine it
 * was: Japanese here, English where CI runs. A test about languages says
 * which one itself.
 */
if (typeof navigator !== 'undefined') {
  Object.defineProperties(navigator, {
    language: { value: 'ja', configurable: true },
    languages: { value: ['ja'], configurable: true },
  });
}
