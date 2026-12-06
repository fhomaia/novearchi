// Photos for picture tiles, keyed by Option.image. Kept apart from questions.ts so the
// worker can import the questions without image assets. Credits sit next to the files.

import boho from '../assets/briefing-styles/boho.jpg?w=800';
import classico from '../assets/briefing-styles/classico.jpg?w=800';
import contemporaneo from '../assets/briefing-styles/contemporaneo.jpg?w=800';
import escandinavo from '../assets/briefing-styles/escandinavo.jpg?w=800';
import industrial from '../assets/briefing-styles/industrial.jpg?w=800';
import maximalista from '../assets/briefing-styles/maximalista.jpg?w=800';
import minimalista from '../assets/briefing-styles/minimalista.jpg?w=800';
import rustico from '../assets/briefing-styles/rustico.jpg?w=800';
import pedrasNobres from '../assets/briefing-materials/pedras-nobres.jpg?w=800';
import pedrasNaturais from '../assets/briefing-materials/pedras-naturais.jpg?w=800';
import madeiraClara from '../assets/briefing-materials/madeira-clara.jpg?w=800';
import madeiraEscura from '../assets/briefing-materials/madeira-escura.jpg?w=800';
import madeiraVermelha from '../assets/briefing-materials/madeira-vermelha.jpg?w=800';
import fibrasNaturais from '../assets/briefing-materials/fibras-naturais.jpg?w=800';
import moveisMetalicos from '../assets/briefing-materials/moveis-metalicos.jpg?w=800';
import madeiraNobre from '../assets/briefing-materials/madeira-nobre.jpg?w=800';
import moveisProntos from '../assets/briefing-materials/moveis-prontos.jpg?w=800';
import designExclusivo from '../assets/briefing-materials/design-exclusivo.jpg?w=800';
import papelDeParede from '../assets/briefing-materials/papel-de-parede.jpg?w=800';
import serralheria from '../assets/briefing-materials/serralheria.jpg?w=800';
import xadrez from '../assets/briefing-materials/xadrez.jpg?w=800';
import liso from '../assets/briefing-materials/liso.jpg?w=800';
import listras from '../assets/briefing-materials/listras.jpg?w=800';
import estampados from '../assets/briefing-materials/estampados.jpg?w=800';
import floral from '../assets/briefing-materials/floral.jpg?w=800';

export const briefingImages: Record<string, string> = {
  boho,
  classico,
  contemporaneo,
  escandinavo,
  industrial,
  maximalista,
  minimalista,
  rustico,
  'pedras-nobres': pedrasNobres,
  'pedras-naturais': pedrasNaturais,
  'madeira-clara': madeiraClara,
  'madeira-escura': madeiraEscura,
  'madeira-vermelha': madeiraVermelha,
  'fibras-naturais': fibrasNaturais,
  'moveis-metalicos': moveisMetalicos,
  'madeira-nobre': madeiraNobre,
  'moveis-prontos': moveisProntos,
  'design-exclusivo': designExclusivo,
  'papel-de-parede': papelDeParede,
  serralheria,
  xadrez,
  liso,
  listras,
  estampados,
  floral,
};
