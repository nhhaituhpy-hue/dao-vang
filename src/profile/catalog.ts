import { campaignSummary, worldUnlocked } from '../campaign/rules';
import { ITEMS, type ItemTag } from '../config/items';
import { CAMPAIGN_LEVELS, WORLDS } from '../config/levels';
import { getLang, t } from '../core/i18n';
import type { SaveData } from '../core/settings';
import { achievements } from '../modes/records';

const names: Record<string, [string, string]> = {
  'gold-small': ['Vàng nhỏ', 'Small nugget'], 'gold-medium': ['Vàng vừa', 'Medium nugget'],
  'gold-large': ['Vàng lớn', 'Large nugget'], 'gold-giant': ['Vàng khổng lồ', 'Giant nugget'],
  'gold-bag': ['Bao vàng', 'Gold sack'], 'ancient-gold': ['Vàng cổ', 'Ancient gold'],
  diamond: ['Kim cương', 'Diamond'], 'sun-crystal': ['Pha lê mặt trời', 'Sun crystal'],
  'ice-crystal': ['Pha lê băng', 'Ice crystal'], 'diamond-pink': ['Kim cương hồng', 'Pink diamond'],
  amethyst: ['Thạch anh tím', 'Amethyst'], meteor: ['Thiên thạch', 'Meteor'],
  'star-shard': ['Mảnh sao', 'Star shard'], crown: ['Vương miện', 'Crown'],
  bullion: ['Vàng thỏi', 'Gold bar'], idol: ['Tượng thần', 'Idol'],
  spikes: ['Bẫy gai', 'Spikes'], 'hot-gold': ['Vàng nóng', 'Hot gold'],
  ruby: ['Hồng ngọc', 'Ruby'], 'diamond-black': ['Kim cương đen', 'Black diamond'],
  obsidian: ['Hắc diện thạch', 'Obsidian'], pearl: ['Ngọc trai', 'Pearl'],
  'sea-coin': ['Xu cổ', 'Sea coin'], chest: ['Rương kho báu', 'Treasure chest'],
  'sea-mine': ['Thủy lôi', 'Sea mine'], emerald: ['Ngọc lục bảo', 'Emerald'],
  mushroom: ['Nấm', 'Mushroom'], lotus: ['Hoa sen', 'Lotus'], opal: ['Opal', 'Opal'],
  'dino-skull': ['Sọ khủng long', 'Dinosaur skull'], fossil: ['Hóa thạch', 'Fossil'],
  'rock-small': ['Đá nhỏ', 'Small rock'], 'rock-big': ['Đá lớn', 'Boulder'], bone: ['Xương', 'Bone'],
  'mystery-bag': ['Túi bí ẩn', 'Mystery bag'], tnt: ['Thùng TNT', 'TNT crate'],
  mole: ['Chuột chũi', 'Mole'], 'mole-gem': ['Chuột ngậm ngọc', 'Jewel mole'],
};
const groups: Record<ItemTag, [string, string]> = {
  gold: ['Vàng', 'Gold'], gem: ['Đá quý', 'Gems'], rock: ['Đá', 'Rocks'], junk: ['Di vật', 'Remains'],
  plant: ['Thực vật', 'Plants'], treasure: ['Kho báu', 'Treasures'], animal: ['Động vật', 'Animals'],
  mystery: ['May mắn', 'Chance'], tnt: ['Chất nổ', 'Explosives'], trap: ['Bẫy', 'Traps'],
};

// Order specimens by the first mine in which the player can encounter them.
const habitats = new Map<string, Set<string>>();
for (const level of CAMPAIGN_LEVELS) {
  for (const [id, count] of Object.entries(level.counts)) {
    if (!count) continue;
    if (!habitats.has(id)) habitats.set(id, new Set());
    habitats.get(id)!.add(level.world);
  }
}

export function collection(data: SaveData) {
  const lang = getLang() === 'vi' ? 0 : 1;
  return [...habitats].map(([id, worlds]) => {
    const { tag, value, weight, sprites } = ITEMS[id];
    const variant = ['gold-small', 'gold-medium', 'gold-large', 'gold-giant'].indexOf(id);
    const icon = `items/${sprites[Math.max(0, variant)]}`;
    return {
      id, name: names[id][lang], group: groups[tag][lang], value, weight, icon,
      count: data.arcade.profile.counts[id] ?? 0,
      hazard: tag === 'trap' || tag === 'tnt',
      worlds: WORLDS.filter((w) => worlds.has(w.id)).map((w) => t(w.nameKey)).join(', '),
    };
  });
}

const outfits = [
  ['idle', 'Thợ mỏ', 'Miner', ''],
  ['cowboy', 'Cao bồi', 'Cowboy', '01-coin'],
  ['explorer', 'Nhà thám hiểm', 'Explorer', 'desert'],
  ['arctic', 'Thợ mỏ Bắc Cực', 'Arctic miner', 'ice'],
  ['diver', 'Thợ lặn', 'Diver', 'ocean'],
  ['astronaut', 'Phi hành gia', 'Astronaut', '11-icon-map'],
  ['golden', 'Thợ mỏ hoàng kim', 'Golden miner', '02-bullion'],
  ['jade', 'Ngọc bích', 'Jade', '19-idol'],
  ['royal', 'Hoàng gia', 'Royal', '12-star'],
] as const;

/** Derive eligibility every time: a skin id from a file never grants a reward on its own. */
export function wardrobe(data: SaveData) {
  const vi = getLang() === 'vi';
  const badges = achievements(data);
  const options = outfits.map(([id, nameVi, nameEn, unlock]) => {
    const world = WORLDS.find((w) => w.id === unlock);
    const badge = badges.find((a) => a.badge === `badges/${unlock}`);
    const unlocked = world ? worldUnlocked(data, world.id) : badge?.unlocked ?? !unlock;
    const requirement = world ? `${vi ? 'Mở' : 'Unlock'} ${t(world.nameKey)}` :
      badge?.description ?? (vi ? 'Có sẵn' : 'Available from the start');
    return { id, name: vi ? nameVi : nameEn, icon: `miner/miner-${id}`, requirement, unlocked, equipped: false };
  });
  const selected = options.find((skin) => skin.unlocked && skin.id === data.arcade.profile.skin) ?? options[0];
  selected.equipped = true;
  return options;
}

export function equippedSkin(data: SaveData): string {
  return wardrobe(data).find((skin) => skin.equipped)!.id;
}

export function setSkin(data: SaveData, id: string): boolean {
  if (!wardrobe(data).some((skin) => skin.id === id && skin.unlocked)) return false;
  data.arcade.profile.skin = id;
  return true;
}

export function profileStats(data: SaveData) {
  const { stats, arcade } = data;
  const { profile } = arcade;
  const { cleared, stars } = campaignSummary(data);
  const biggest = names[profile.largestGold];
  const accuracy = stats.launches ? 100 * Math.max(0, stats.launches - stats.misses) / stats.launches : 0;
  return {
    seconds: Math.floor(stats.playSeconds), launches: stats.launches, accuracy: Math.round(accuracy * 10) / 10,
    gold: stats.gold, diamonds: profile.diamonds, revenue: profile.revenue,
    largest: biggest ? biggest[getLang() === 'vi' ? 0 : 1] : '—', combo: stats.maxCombo, cleared, stars,
    versus: [...arcade.versus], found: [...habitats.keys()].filter((id) => profile.counts[id] > 0).length,
    unlocked: achievements(data).filter((a) => a.unlocked).length,
  };
}
