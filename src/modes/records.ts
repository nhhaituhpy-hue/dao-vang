import { uid, worldUnlocked } from '../campaign/rules';
import { CAMPAIGN_LEVELS, WORLDS } from '../config/levels';
import { getLang } from '../core/i18n';
import { BOARD_SIZE, DAILY_ATTEMPTS, validDay, validScore, type SaveData } from '../core/settings';

/** Vietnam uses UTC+7 year-round. Never use the browser's local calendar for a seed. */
export function vietnamDay(now = Date.now()): string {
  return new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** Supply vietnamDay() inside the transaction, not the date of an old menu or run. */
export function dailyInfo(data: SaveData, day: string): { remaining: number; best: number; streak: number } {
  const a = data.arcade;
  if (!validDay(day)) return { remaining: 0, best: 0, streak: 0 };
  const today = a.daily.find((row) => row.day === day);
  const yesterday = a.daily.find((row) => Date.parse(day) - Date.parse(row.day) === 86_400_000);
  const remaining = day < a.day ? 0 : DAILY_ATTEMPTS - (day === a.day ? a.tickets.length : 0);
  const canExtend = remaining > 0 || (day === a.day && a.tickets.some((ticket) => ticket !== null));
  return {
    remaining,
    best: today?.score ?? 0,
    streak: today?.streak || (canExtend && yesterday?.streak) || 0,
  };
}

/** Mutators in this module must run inside SaveStore.transact(). Starts, not finishes, spend attempts. */
export function beginDaily(data: SaveData, day: string): string | null {
  const a = data.arcade;
  if (!dailyInfo(data, day).remaining) return null;
  if (a.day !== day) {
    a.day = day;
    a.tickets = [];
  }
  const ticket = uid(`daily-${day}-${a.tickets.length}`);
  a.tickets.push(ticket);
  return ticket;
}

export function finishDaily(data: SaveData, day: string, ticket: string, score: number, win: boolean): boolean {
  const a = data.arcade;
  if (a.day !== day || !validDay(day) || typeof ticket !== 'string' || !validScore(score) || typeof win !== 'boolean') return false;
  const slot = a.tickets.indexOf(ticket);
  if (slot < 0) return false;
  const today = a.daily[0]?.day === day ? a.daily[0] : undefined;
  const row = today ?? { day, score: 0, streak: 0 };
  // A retry can improve the score, but never advances the streak twice or stacks bonuses.
  const streak = win && !row.streak ? dailyInfo(data, day).streak + 1 : row.streak;
  const points = score + (win ? (streak - 1) * 100 : 0);
  if (!validScore(points)) return false;
  a.tickets[slot] = null;
  row.streak = streak;
  row.score = Math.max(row.score, points);
  a.bestStreak = Math.max(a.bestStreak, streak);
  if (!today) {
    a.daily.unshift(row);
    a.daily.splice(BOARD_SIZE);
  }
  return true;
}

export function recordTimeAttack(data: SaveData, score: number): void {
  if (!validScore(score)) return;
  const top = data.arcade.timeAttack;
  top.push(score);
  top.sort((x, y) => y - x).splice(BOARD_SIZE);
}

export function recordPuzzle(data: SaveData, index: number, drops: number): void {
  const best = data.arcade.puzzles;
  if (!Number.isInteger(index) || index < 0 || index >= best.length || !validScore(drops) || !drops) return;
  best[index] = Math.min(best[index] || drops, drops);
}

export function recordVersus(data: SaveData, winner: 1 | 2, score: number): void {
  if ((winner !== 1 && winner !== 2) || !validScore(score)) return;
  const a = data.arcade;
  a.versus[winner - 1] = Math.min(99_999_999, a.versus[winner - 1] + 1);
  a.versusBest = Math.max(a.versusBest, score);
}

/** Return detached display data. The UI must not mutate stored scores or open tickets. */
export function records(data: SaveData) {
  const { timeAttack, daily, puzzles, versus } = data.arcade;
  return {
    timeAttack: [...timeAttack], daily: daily.map(({ day, score }) => ({ day, score })),
    puzzles: [...puzzles], versus: [...versus],
  };
}

export function achievements(data: SaveData) {
  const { feats: f, bestStreak, puzzles, timeAttack, versusBest } = data.arcade;
  const lang = getLang();
  const award = (id: string, unlocked: boolean, vi: [string, string], en: [string, string]) => {
    const [name, description] = lang === 'vi' ? vi : en;
    return { badge: `badges/${id}`, name, description, unlocked };
  };
  const won = (id: string) => data.levels[id]?.wins >= 1;
  const best = timeAttack[0] ?? 0;
  return [
    award('01-coin', won(CAMPAIGN_LEVELS[0].id),
      ['Đồng tiền đầu tiên', 'Thắng màn đầu tiên của chiến dịch.'], ['First coin', 'Win the first campaign level.']),
    award('02-bullion', f.revenue >= 100_000,
      ['Đại gia mỏ vàng', 'Kiếm tổng cộng 100.000$ trong chiến dịch.'], ['Gold baron', 'Earn $100,000 across campaign runs.']),
    award('03-crown', f.revenue >= 1_000_000,
      ['Triệu phú', 'Kiếm tổng cộng 1.000.000$ trong chiến dịch.'], ['Millionaire', 'Earn $1,000,000 across campaign runs.']),
    award('04-diamond', f.diamonds >= 100,
      ['Thợ săn kim cương', 'Kéo lên 100 viên kim cương.'], ['Diamond hunter', 'Collect 100 diamonds.']),
    award('05-gold-02', f.giants >= 50,
      ['Nặng ký', 'Kéo lên 50 cục vàng khổng lồ.'], ['Heavy lifter', 'Collect 50 giant gold nuggets.']),
    award('06-icon-check', f.noMiss,
      ['Bách phát bách trúng', 'Thắng một màn mà không trượt lần nào.'], ['Perfect aim', 'Win a level without missing a drop.']),
    award('07-gold-bag', f.frugal,
      ['Thắt lưng buộc bụng', 'Qua trọn một thế giới mà không mua đồ.'], ['Thrifty miner', 'Clear a whole world without buying anything.']),
    award('08-tnt', f.blasts >= 50,
      ['Chuyên gia thuốc nổ', 'Dùng 50 thỏi thuốc nổ.'], ['Demolition expert', 'Use 50 sticks of dynamite.']),
    award('09-timepiece', f.lastSecond,
      ['Phút chót', 'Thắng nhờ lượt kéo cuối sau khi hết giờ.'], ['Just in time', 'Win with the final haul after time runs out.']),
    award('10-mystery-bag', f.rare,
      ['Túi may mắn', 'Tìm thấy kho báu hiếm trong túi bí ẩn.'], ['Lucky bag', 'Find rare treasure in a mystery bag.']),
    award('11-icon-map', worldUnlocked(data, WORLDS[WORLDS.length - 1].id),
      ['Nhà thám hiểm', `Mở khóa cả ${WORLDS.length} thế giới.`], ['Explorer', `Unlock all ${WORLDS.length} worlds.`]),
    award('12-star', CAMPAIGN_LEVELS.every(({ id }) => won(id) && data.levels[id].bestStars === 3),
      ['Bầu trời sao', `Thu thập đủ ${CAMPAIGN_LEVELS.length * 3} sao chiến dịch.`], ['Starry sky', `Collect all ${CAMPAIGN_LEVELS.length * 3} campaign stars.`]),
    award('13-heart', f.unhurt,
      ['Trái tim thép', 'Qua trọn một thế giới mà không mất mạng.'], ['Iron heart', 'Clear a whole world without losing a life.']),
    award('14-golden-egg', bestStreak >= 7,
      ['Tuần lễ vàng', 'Thắng Thử Thách Ngày 7 ngày liên tiếp.'], ['Golden week', 'Win the Daily Challenge 7 days in a row.']),
    award('15-mole-gem-1', best >= 1000,
      ['Nhanh như chớp', 'Đạt 1.000 điểm Đua Thời Gian.'], ['Quick draw', 'Score 1,000 in Time Attack.']),
    award('16-fossil', puzzles.some((drops) => drops > 0),
      ['Tìm ra rồi!', 'Giải được một câu đố.'], ['Eureka!', 'Solve a puzzle.']),
    award('17-pearl', bestStreak >= 1,
      ['Viên ngọc ngày mới', 'Thắng một Thử Thách Ngày.'], ['Pearl of the day', 'Win a Daily Challenge.']),
    award('18-meteor', best >= 5000,
      ['Tốc độ sao băng', 'Đạt 5.000 điểm Đua Thời Gian.'], ['Meteoric speed', 'Score 5,000 in Time Attack.']),
    award('19-idol', puzzles.every((drops) => drops > 0),
      ['Bậc thầy giải đố', 'Giải đủ 5 câu đố.'], ['Puzzle master', 'Solve all 5 puzzles.']),
    award('20-trophy', versusBest >= 1000,
      ['Vô địch Đấu Đôi', 'Thắng một trận Đấu Đôi với ít nhất 1.000 điểm.'], ['Versus champion', 'Win a Versus match with at least 1,000 points.']),
  ];
}
