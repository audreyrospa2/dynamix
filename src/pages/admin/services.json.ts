// Current content of the four programme pages, used as the template when duplicating.
import { editable as p } from '../../data/pages';

export const GET = () => new Response(JSON.stringify({
  wellness: p.wellnessPage,
  corporate: p.corporatePage,
  facilitation: p.facilitationPage,
  tailored: p.tailored,
}));
