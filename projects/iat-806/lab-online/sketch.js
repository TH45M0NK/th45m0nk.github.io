const sketch1 = (p) => {
  // sketch 1 - adjustments
  let frames = [];
  let numFrames = 8;
  let a = 32; // safe margin
  let centerx = 32 + a / 2;
  let centery = 4 + a / 2;

  p.setup = async () => {
    p.createCanvas(256 + a, 256 + a);
    for (let i = 0; i < numFrames; i++) {
      frames.push(await p.loadImage(`Ken101-Frames/${i + 1}.png`));
    }
  };

  p.draw = () => {
    if (frames.length === 0) return;

    p.background(0, 0, 0);
    p.fill(255);

    let speed = 10;
    let slowFrame = p.floor(p.frameCount / speed);
    let index = slowFrame % frames.length;

    p.image(frames[0], 0, 0);

    if (index == 0) {
      p.image(frames[0], centerx, centery);
    } else {
      p.image(frames[index], centerx, centery);
    }
  };
};

const sketch2 = (p) => {
  // sketch 2 - adjustments
  let frames2 = [];
  let numFrames = 8;
  let a = 32; // safe margin
  let centerx = 32 + a / 2;
  let centery = 4 + a / 2;

  p.setup = async () => {
    p.createCanvas(256 + a, 256 + a);
    for (let i = 0; i < numFrames; i++) {
      frames2.push(await p.loadImage(`Touka101-Frames/${i + 1}.png`));
    }
  };

  p.draw = () => {
    if (frames2.length === 0) return;

    p.background(0, 0, 0);
    p.fill(255);

    let speed = 10;
    let slowFrame = p.floor(p.frameCount / speed);
    let index = slowFrame % frames2.length;

    p.image(frames2[0], 0, 0);

    if (index == 0) {
      p.image(frames2[0], centerx, centery);
    } else {
      p.image(frames2[index], centerx, centery);
    }
  };
};

let p1 = new p5(sketch1, "sketch1");
let p2 = new p5(sketch2, "sketch2");

let player;
let isPlayerReady = false;

// youtube api
function onYouTubeIframeAPIReady() {
  if (player) return; // only make the player once
  player = new YT.Player("yt-player-kaneki", {
    height: "10",
    width: "10",
    videoId: "QJJYpsA5tv8", // YT id
    playerVars: {
      playsinline: 1,
      controls: 0,
      disablekb: 1,
      origin: window.location.origin, // tells YouTube which site is asking (helps when running locally)
      autoplay: 1,
    },
    events: {
      onError: (e) => console.warn("YouTube player error " + e.data + " (153 or 150/101 means this address is not allowed to play it)"),
      onReady: (event) => {
        isPlayerReady = true;
        event.target.setVolume(100);
        event.target.playVideo(); // <-- play on the load!
      },
    },
  });
}

// stop the animation and the audio while the mouse or a finger is held down.
// with a finger only a touch on the drawings counts, so scrolling the page does not pause them.
let held = false;
let wasPlaying = false;

window.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "mouse" && !event.target.closest("canvas")) return;
  held = true;
  p1.noLoop();
  p2.noLoop();
  if (isPlayerReady) {
    wasPlaying = player.getPlayerState() === 1; // 1 = playing
    player.pauseVideo(); // pause audio
  }
});

// release everything to resume
function release(event) {
  if (!held) return;
  held = false;
  p1.loop();
  p2.loop();
  // a finger that started scrolling (pointercancel) must not start music that was not playing
  if (isPlayerReady && (event.type === "pointerup" || wasPlaying)) {
    player.playVideo(); // resume audio
  }
}
window.addEventListener("pointerup", release);
window.addEventListener("pointercancel", release);

// the YouTube script can finish loading before this file runs, and then it never calls
// onYouTubeIframeAPIReady for us. so: if it is already here, start it now; if not, it will call us.
if (window.YT && YT.Player) onYouTubeIframeAPIReady();
