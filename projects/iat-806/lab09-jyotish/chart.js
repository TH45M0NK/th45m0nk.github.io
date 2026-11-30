// chart.js
// the maths of the birth chart. there is no AI in this file.
// the planet positions come from astronomy-engine, and everything else is plain arithmetic.
// settings: sidereal zodiac, Lahiri ayanamsa, whole sign houses, apparent positions, mean node.

const Jyotish = (function () {
  const SIGNS = [
    "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
    "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
  ];

  const NAKSHATRAS = [
    "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu",
    "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta",
    "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula", "Purva Ashadha",
    "Uttara Ashadha", "Shravana", "Dhanishtha", "Shatabhisha", "Purva Bhadrapada",
    "Uttara Bhadrapada", "Revati",
  ];

  // the lord of every nakshatra repeats in this order, 3 times around the zodiac
  const DASHA_ORDER = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];
  const DASHA_YEARS = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };
  const YEAR_DAYS = 365.256364; // the same year length that PyJHora uses for Vimshottari

  // the planets we ask astronomy-engine for
  const BODIES = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];

  const rad = (d) => (d * Math.PI) / 180;
  const deg = (r) => (r * 180) / Math.PI;
  const norm = (d) => ((d % 360) + 360) % 360;
  // the difference between two angles, always between -180 and 180
  const signedSep = (a, b) => ((a - b + 540) % 360) - 180;

  // how many hours the clock in this place is ahead of UT, on this date.
  // zone is a name like "Asia/Tehran", so old daylight saving rules are used too.
  function offsetHours(zone, y, mo, d, h, mi) {
    let guess = Date.UTC(y, mo - 1, d, h, mi);
    // look at the same moment in that zone, and see how far the clock is from what we typed
    for (let i = 0; i < 2; i++) {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit",
        day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
      }).formatToParts(new Date(guess));
      const p = {};
      for (const x of parts) p[x.type] = Number(x.value);
      const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      guess -= shown - Date.UTC(y, mo - 1, d, h, mi);
    }
    return (Date.UTC(y, mo - 1, d, h, mi) - guess) / 3600000;
  }

  // the Julian day number of a moment (in UT)
  const julianDay = (date) => date.getTime() / 86400000 + 2440587.5;

  // Lahiri ayanamsa: 23.245524743 degrees (mean) on 21 March 1956, then it grows with the precession.
  function lahiriAyanamsa(date) {
    const precession = (t) => (5028.796195 * t + 1.1054348 * t * t) / 3600; // degrees
    const t = (julianDay(date) - 2451545) / 36525;
    const t0 = (2435553.5 - 2451545) / 36525;
    return 23.245524743 + precession(t) - precession(t0);
  }

  // where a planet is on the tropical zodiac (apparent, true ecliptic of date)
  function tropicalLongitude(name, date) {
    const time = new Astronomy.AstroTime(date);
    const vector = Astronomy.GeoVector(Astronomy.Body[name], time, true);
    const rotated = Astronomy.RotateVector(Astronomy.Rotation_EQJ_ECT(time), vector);
    // the ayanamsa is a mean value, so we take the small nutation wobble out of the longitude too
    return norm(Astronomy.SphereFromVector(rotated).lon - Astronomy.e_tilt(time).dpsi / 3600);
  }

  // the mean lunar node (Rahu) on the tropical zodiac
  function meanNode(date) {
    const t = (julianDay(date) - 2451545) / 36525;
    return norm(125.0445479 - 1934.1362891 * t + 0.0020754 * t * t + (t * t * t) / 467441 - (t * t * t * t) / 60616000);
  }

  // the ascendant (the sign rising in the east) on the tropical zodiac
  function tropicalAscendant(date, lat, lon) {
    const time = new Astronomy.AstroTime(date);
    const ramc = norm(Astronomy.SiderealTime(time) * 15 + lon); // sidereal time at this place, in degrees
    const eps = rad(Astronomy.e_tilt(time).tobl);
    const phi = rad(lat);
    const y = Math.cos(rad(ramc));
    const x = -(Math.sin(rad(ramc)) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps));
    return norm(deg(Math.atan2(y, x)) - Astronomy.e_tilt(time).dpsi / 3600);
  }

  // sidereal longitude of a body: "Sun", "Moon", ..., "Rahu", "Ketu"
  function siderealLongitude(name, date) {
    const ayanamsa = lahiriAyanamsa(date);
    if (name === "Rahu") return norm(meanNode(date) - ayanamsa);
    if (name === "Ketu") return norm(meanNode(date) - ayanamsa + 180);
    return norm(tropicalLongitude(name, date) - ayanamsa);
  }

  // a body is retrograde when its longitude gets smaller from one day to the next
  function isRetrograde(name, date) {
    if (name === "Rahu" || name === "Ketu") return true; // the nodes always move backwards
    if (name === "Sun" || name === "Moon") return false;
    const before = new Date(date.getTime() - 43200000);
    const after = new Date(date.getTime() + 43200000);
    return signedSep(siderealLongitude(name, after), siderealLongitude(name, before)) < 0;
  }

  // everything we say about a longitude: sign, degree, nakshatra, pada
  function describe(lon) {
    const nakSize = 360 / 27;
    const nak = Math.floor(lon / nakSize) % 27;
    return {
      lon: lon,
      sign: Math.floor(lon / 30),
      signName: SIGNS[Math.floor(lon / 30)],
      degree: lon % 30,
      nakshatra: NAKSHATRAS[nak],
      nakshatraIndex: nak,
      pada: Math.floor((lon % nakSize) / (nakSize / 4)) + 1,
      nakshatraLord: DASHA_ORDER[nak % 9],
    };
  }

  // Vimshottari dasha: the Moon's nakshatra tells us which planet period we were born in.
  function vimshottari(moonLon, birth, now) {
    const nakSize = 360 / 27;
    const nak = Math.floor(moonLon / nakSize) % 27;
    const passed = (moonLon % nakSize) / nakSize; // how much of the nakshatra the Moon had crossed
    const first = DASHA_ORDER[nak % 9];
    const dayMs = 86400000;

    // the first period was already running at birth, so it starts before the birth
    const periods = [];
    let start = birth.getTime() - passed * DASHA_YEARS[first] * YEAR_DAYS * dayMs;
    for (let i = 0; i < 9; i++) {
      const lord = DASHA_ORDER[(DASHA_ORDER.indexOf(first) + i) % 9];
      const end = start + DASHA_YEARS[lord] * YEAR_DAYS * dayMs;
      periods.push({ lord: lord, start: new Date(start), end: new Date(end), years: DASHA_YEARS[lord] });
      start = end; // the end of one period is the start of the next
    }

    const current = periods.find((p) => now >= p.start && now < p.end) || null;

    // inside a period the sub periods (antardasha) follow the same order, starting with the same lord
    let sub = null;
    if (current) {
      let s = current.start.getTime();
      for (let i = 0; i < 9; i++) {
        const lord = DASHA_ORDER[(DASHA_ORDER.indexOf(current.lord) + i) % 9];
        const e = s + (current.years * DASHA_YEARS[lord] * YEAR_DAYS * dayMs) / 120;
        if (now.getTime() >= s && now.getTime() < e) {
          sub = { lord: lord, start: new Date(s), end: new Date(e) };
          break;
        }
        s = e;
      }
    }
    return { balanceLord: first, balanceYears: DASHA_YEARS[first] * (1 - passed), periods: periods, current: current, sub: sub };
  }

  // the whole chart. input: { year, month, day, hour, minute, lat, lon, zone | offset }
  function makeChart(input, now) {
    now = now || new Date();
    const offset = input.offset !== undefined ? Number(input.offset) : offsetHours(input.zone, input.year, input.month, input.day, input.hour, input.minute);
    // the clock time minus the offset is the moment in UT
    const date = new Date(Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute) - offset * 3600000);
    const ayanamsa = lahiriAyanamsa(date);

    const lagna = describe(norm(tropicalAscendant(date, input.lat, input.lon) - ayanamsa));
    const planets = [];
    for (const name of BODIES.concat(["Rahu", "Ketu"])) {
      const p = describe(siderealLongitude(name, date));
      p.name = name;
      p.retrograde = isRetrograde(name, date);
      p.house = ((p.sign - lagna.sign + 12) % 12) + 1; // whole sign houses
      planets.push(p);
    }
    const moon = planets.find((p) => p.name === "Moon");

    return {
      input: input,
      offset: offset,
      utc: date.toISOString(),
      ayanamsa: ayanamsa,
      lagna: lagna,
      planets: planets,
      moonSign: moon.signName,
      dasha: vimshottari(moon.lon, date, now),
      settings: "sidereal, Lahiri ayanamsa, whole sign houses, apparent positions, mean node",
    };
  }

  return { SIGNS, NAKSHATRAS, offsetHours, lahiriAyanamsa, siderealLongitude, tropicalAscendant, describe, vimshottari, makeChart };
})();

if (typeof module !== "undefined") module.exports = Jyotish;
