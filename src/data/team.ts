// Portraits for the "Our team" section on the About page (files in /public/images/team).
// Add or remove portraits here; the section lays them out automatically.
const faces = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `/images/team/${prefix}-${String(i + 1).padStart(2, '0')}.webp`);

export const trainerPhotos = faces('trainer', 14);
export const facilitatorPhotos = faces('facilitator', 21);
