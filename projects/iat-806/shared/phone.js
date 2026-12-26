// phone.js: small helpers so the sketches work on phones and tablets
// ------------------------------------------------------------
//   Phone.touch                    true on a touch screen
//   Phone.upright                  true on a phone or tablet held upright: its camera gives a
//                                  tall picture, so the canvas should be tall too
//   Phone.button("id", action)     an on-screen button does what a key does
//   Phone.reloadOnTurn()           camera sketches: start again when the phone is turned
//   Phone.playSound()              iPhone: play even when the ring/silent switch is on silent
//   Phone.micSound()               iPhone: call before asking for the microphone
// ------------------------------------------------------------
const Phone = {
  touch: window.matchMedia("(pointer: coarse)").matches,
  upright: window.matchMedia("(pointer: coarse) and (orientation: portrait)").matches,

  // turning the phone changes the shape of the camera picture, so the sketch starts again in the new shape
  reloadOnTurn() {
    if (!this.touch) return;
    window.matchMedia("(orientation: portrait)").addEventListener("change", () => location.reload());
  },

  // an iPhone treats sound made by a web page as background sound, so the ring/silent switch mutes
  // it. "playback" says the sound is the point of the page. other browsers have no such setting.
  // the microphone does not work in that mode, so go back to "auto" before asking for it
  playSound() {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
  },
  micSound() {
    if (navigator.audioSession) navigator.audioSession.type = "auto";
  },

  button(id, action) {
    const button = document.getElementById(id);
    if (!button) return;
    button.addEventListener("click", () => {
      action(button);
      button.blur(); // so the space bar does not press it again
    });
  },
};
