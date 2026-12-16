// Portraits for the "Our team" section on the About page (files in /public/images/team).
// For now only trainer-14.webp is shown, in both groups. The other portraits are still in
// /public/images/team; to bring them back, switch the two lines below to the "ALL" lists.
const faces = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `/images/team/${prefix}-${String(i + 1).padStart(2, '0')}.webp`);

const ALL_TRAINERS = faces('trainer', 14);
const ALL_FACILITATORS = faces('facilitator', 21);

export const trainerPhotos = ['/images/team/trainer-14.webp']; // ALL_TRAINERS
export const facilitatorPhotos = ['/images/team/trainer-14.webp']; // ALL_FACILITATORS
