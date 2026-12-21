// One profile per page load so fog, camera and streaming distances stay in sync.
const quality = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("quality");
const quest = typeof navigator !== "undefined" && /OculusBrowser|Quest/i.test(navigator.userAgent);
export const light = quality === "light" || (quality !== "full" && quest);
export const viewDistance = light ? 105 : 150;
