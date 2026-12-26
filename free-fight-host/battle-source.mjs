import {readFile} from 'node:fs/promises';

const mission = '../VGミッションファイト/';
const locations = [
  '../VGカードリスト/card-metadata.js', '../VGデッキ作成/VG-Deck-rules.js',
  ...['ability-blocks', 'ability-vocabulary-data', 'ability-vocabulary', 'mission-text-compiler',
    'mission-text-runtime', 'mission-abilities', 'mission-skill-engine', 'mission-events',
    'mission-learning', 'mission-battle'].map(name => mission + name + '.js')
];
const read = path => readFile(new URL(path, import.meta.url), 'utf8');

export function compactBattleCards(catalog) {
  return JSON.parse(JSON.stringify(catalog, (key, value) => key === 'image' ? undefined : value));
}

export async function battleSource() {
  const [scripts, blocks, abilities, terms] = await Promise.all([
    Promise.all(locations.map(read)), read(mission + 'ability-blocks.json'),
    read(mission + 'mission-abilities.json'), read(mission + 'ability-terms.json')
  ]);
  return `${scripts.join('\n')}
    AbilityVocabulary.setKnownTerms(${terms});
    const onlineBattleEngine = {
      Battle:MissionBattle, Events:MissionSkillEvents, Registered:MissionAbilities, Learning:MissionLearning, metadata:VGCardMetadata,
      blocks:new Map(${blocks}.map(row => [row.text, row])), custom:${abilities}
    };`;
}
