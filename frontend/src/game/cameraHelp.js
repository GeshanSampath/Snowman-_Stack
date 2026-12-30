// What went wrong with the camera, and what the player can do about it

const HELP = {
  blocked: {
    title: "Your browser is blocking the camera",
    steps: [
      "Press the icon next to the web address, allow the camera, then try again.",
      "If you opened the link inside WhatsApp, Facebook or Instagram, open it in Chrome or Safari instead.",
    ],
  },
  system: {
    title: "This device is blocking the camera",
    steps: ["Open the device's privacy settings, allow your browser to use the camera, then try again."],
  },
  missing: {
    title: "No camera found",
    steps: ["Connect a camera or turn it on, then try again. You can also play on a phone."],
  },
  busy: {
    title: "The camera isn't responding",
    steps: ["Close other apps and tabs that use the camera, such as Zoom or WhatsApp, then try again."],
  },
  unsupported: {
    title: "This browser can't use the camera",
    steps: ["Open the game in Chrome or Safari instead."],
  },
  tracking: {
    title: "Hand tracking didn't load",
    steps: ["Check your internet connection, then try again."],
  },
};

export const cameraHelp = (problem) => HELP[problem] ?? HELP.busy;

export function cameraProblem(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return /system/i.test(error.message) ? "system" : "blocked";
    case "NotFoundError":
      return "missing";
    default:
      return "busy";
  }
}
