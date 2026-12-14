/**
 * Dice faces and crew activation patterns.
 */

export function rollFace() {
  return 1 + Math.floor(Math.random() * 6);
}

export function makeDie(seq, zone, value = rollFace()) {
  return {
    id: `d${seq}`,
    value,
    zone,
    locked: false,
  };
}

export function runsOf(length) {
  const runs = [];
  for (let start = 1; start <= 7 - length; start++) {
    const run = [];
    for (let n = 0; n < length; n++) run.push(start + n);
    runs.push(run);
  }
  return runs;
}

export function straightFaces(length, required) {
  const faces = new Set();
  for (const run of runsOf(length)) {
    if (!required.every((value) => run.includes(value))) continue;
    for (const value of run) faces.add(value);
  }
  return [...faces].sort((a, b) => a - b);
}

export function bandOk(band, value) {
  if (band === 'low') return value <= 2;
  if (band === 'mid') return value >= 3 && value <= 4;
  if (band === 'high') return value >= 5;
  if (band === 'odd') return value % 2 === 1;
  return false;
}

export function patternBands(pattern) {
  if (pattern === 'low') return ['low', 'low'];
  if (pattern === 'mid') return ['mid', 'mid'];
  if (pattern === 'high') return ['high', 'high'];
  if (pattern === 'lowmid') return ['low', 'mid'];
  if (pattern === 'lowhigh') return ['low', 'high'];
  if (pattern === 'lowmidhigh') return ['low', 'mid', 'high'];
  if (pattern === 'odd') return ['odd', 'odd'];
  return null;
}

export function patternOk(def, values) {
  if (!values.length || values.some((v) => typeof v !== 'number')) return false;
  const bands = patternBands(def.pattern);
  if (bands) return values.length === bands.length && values.every((value, index) => bandOk(bands[index], value));
  if (def.pattern === 'exact') return values.length === def.faces.length && values.every((value, index) => value === def.faces[index]);
  if (def.pattern === 'pair') return values.length === 2 && values[0] === values[1];
  if (def.pattern === 'triple') return values.length === 3 && values.every((v) => v === values[0]);
  if (def.pattern === 'straight') {
    const nums = values.slice().sort((a, b) => a - b);
    if (new Set(nums).size !== nums.length) return false;
    return nums[nums.length - 1] - nums[0] === nums.length - 1;
  }
  if (def.pattern === 'counter') {
    const nums = values.filter((value) => typeof value === 'number');
    if (!nums.length || nums.length !== values.length) return false;
    return nums.reduce((sum, value) => sum + value, 0) >= (def.threshold || 0);
  }
  return false;
}

export function slotAccepts(def, slots, dice, slotIndex, die) {
  const pattern = def.pattern;
  const value = die.value;
  const others = [];
  slots.forEach((id, index) => {
    if (index === slotIndex || !id) return;
    const placed = dice.get(id);
    if (placed) others.push(placed.value);
  });
  const bands = patternBands(pattern);
  if (bands) return bandOk(bands[slotIndex], value);
  if (pattern === 'exact') return value === def.faces[slotIndex];
  if (pattern === 'pair' || pattern === 'triple') return others.every((v) => v === value);
  if (pattern === 'counter') return true;
  if (pattern === 'straight') {
    if (others.includes(value)) return false;
    return runsOf(slots.length).some((run) => others.every((v) => run.includes(v)) && run.includes(value));
  }
  return false;
}
