// Đổi ngày dương sang âm lịch Việt Nam (múi giờ UTC+7).
// Cách tính theo thuật toán công bố của Hồ Ngọc Đức, dựa trên công thức thiên văn của Jean Meeus.

const TZ = 7;
const RAD = Math.PI / 180;
const SYNODIC = 29.530588853;
const NEW_MOON_1900 = 2415021.076998695;
const SYNODIC_MEAN = 29.53058868;

export function toJdn(year, month, day) {
  return Math.round(Date.UTC(year, month - 1, day) / 86400000) + 2440588;
}

// Ngày (theo giờ Việt Nam) chứa điểm sóc thứ k kể từ 1/1900.
function newMoonDay(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const sin = (deg) => Math.sin(deg * RAD);

  let mean = 2415020.75933 + SYNODIC_MEAN * k + 0.0001178 * T2 - 0.000000155 * T3;
  mean += 0.00033 * sin(166.56 + 132.87 * T - 0.009173 * T2);

  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mp = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;

  const correction =
    (0.1734 - 0.000393 * T) * sin(M) + 0.0021 * sin(2 * M)
    - 0.4068 * sin(Mp) + 0.0161 * sin(2 * Mp) - 0.0004 * sin(3 * Mp)
    + 0.0104 * sin(2 * F) - 0.0051 * sin(M + Mp) - 0.0074 * sin(M - Mp)
    + 0.0004 * sin(2 * F + M) - 0.0004 * sin(2 * F - M) - 0.0006 * sin(2 * F + Mp)
    + 0.001 * sin(2 * F - Mp) + 0.0005 * sin(2 * Mp + M);

  const deltaT = T < -11
    ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
    : -0.000278 + 0.000265 * T + 0.000262 * T2;

  return Math.floor(mean + correction - deltaT + 0.5 + TZ / 24);
}

// Cung hoàng đạo (0..11) của Mặt Trời lúc 0h giờ Việt Nam, dùng để xác định trung khí.
function sunSector(jdn) {
  const T = (jdn - 2451545.5 - TZ / 24) / 36525;
  const T2 = T * T;
  const M = (357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2) * RAD;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  const dL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(M)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * M)
    + 0.00029 * Math.sin(3 * M);
  const L = (((L0 + dL) % 360) + 360) % 360;
  return Math.floor(L / 30);
}

// Ngày bắt đầu tháng 11 âm (tháng chứa Đông chí) của năm dương đã cho.
function month11(year) {
  const k = Math.floor((toJdn(year, 12, 31) - 2415021) / SYNODIC);
  const start = newMoonDay(k);
  return sunSector(start) >= 9 ? newMoonDay(k - 1) : start;
}

function leapMonthOffset(a11) {
  const k = Math.floor((a11 - NEW_MOON_1900) / SYNODIC + 0.5);
  let i = 1;
  let previous;
  let sector = sunSector(newMoonDay(k + i));
  do {
    previous = sector;
    i += 1;
    sector = sunSector(newMoonDay(k + i));
  } while (sector !== previous && i < 14);
  return i - 1;
}

const cache = new Map();

export function solarToLunar(year, month, day) {
  const jdn = toJdn(year, month, day);
  const hit = cache.get(jdn);
  if (hit) return hit;

  // Ước lượng dư ra rồi lùi dần: điểm sóc sát nửa đêm có thể làm ước lượng lệch một tháng.
  let k = Math.floor((jdn - NEW_MOON_1900) / SYNODIC) + 2;
  let monthStart = newMoonDay(k);
  while (monthStart > jdn) {
    k -= 1;
    monthStart = newMoonDay(k);
  }

  let a11 = month11(year);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = year;
    a11 = month11(year - 1);
  } else {
    lunarYear = year + 1;
    b11 = month11(year + 1);
  }

  const diff = Math.floor((monthStart - a11) / 29);
  let lunarMonth = diff + 11;
  let leap = false;
  if (b11 - a11 > 365) {
    const leapOffset = leapMonthOffset(a11);
    if (diff >= leapOffset) {
      lunarMonth = diff + 10;
      leap = diff === leapOffset;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;

  const result = Object.freeze({ day: jdn - monthStart + 1, month: lunarMonth, year: lunarYear, leap });
  cache.set(jdn, result);
  return result;
}
