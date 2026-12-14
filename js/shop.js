/**
 * End-of-round Astrium shop: crew, relics, and casings.
 */

import { DEFS, DEF_ORDER, RELICS, shopColumns, rollShopRarity } from './catalog.js';
import {
  BANK_MAX,
  casingDefs,
  casingPools,
  scaledCasing,
} from './weapons.js';

export function poolsByRarity(ids, rarityOf) {
  const pools = {};
  for (const id of ids) {
    const rarity = String(rarityOf(id)).toLowerCase();
    if (!pools[rarity]) pools[rarity] = [];
    pools[rarity].push(id);
  }
  return pools;
}

export function stockShop(state) {
  const crewPools = poolsByRarity(
    DEF_ORDER.filter((id) => DEFS[id].rarity !== 'base'),
    (id) => DEFS[id].rarity,
  );
  const relicPools = poolsByRarity(Object.keys(RELICS), (id) => RELICS[id].rarity);
  const casingPool = casingPools();
  const fill = (trackLevel, pools, make) => shopColumns(trackLevel).map((slot) => {
    const id = rollShopRarity(slot.level, pools);
    return id ? make(id, slot) : null;
  }).filter(Boolean);
  const casingColumns = shopColumns(Math.max(state.amenity.level, state.cpu.level));
  let casings = casingColumns.map((slot) => {
    const id = rollShopRarity(slot.level, casingPool);
    if (!id) return null;
    const level = Math.max(1, Math.min(3, Math.ceil(slot.level / 5)));
    const def = scaledCasing(id, level);
    return {
      slot: slot.id,
      slotLevel: slot.level,
      casingId: id,
      level: def.level,
      price: def.shopCost,
      bought: false,
    };
  }).filter(Boolean);
  if (!casings.length) {
    const fallback = casingDefs()[0];
    const def = scaledCasing(fallback.id, 1);
    casings = [{
      slot: 'A',
      slotLevel: 1,
      casingId: fallback.id,
      level: 1,
      price: def.shopCost,
      bought: false,
    }];
  }
  return {
    retired: false,
    crew: fill(state.amenity.level, crewPools, (defId, slot) => ({
      slot: slot.id,
      slotLevel: slot.level,
      defId,
      color: state.crewColors[Math.floor(Math.random() * state.crewColors.length)],
      price: DEFS[defId].cost,
      bought: false,
    })),
    relics: fill(state.cpu.level, relicPools, (relicId, slot) => ({
      slot: slot.id,
      slotLevel: slot.level,
      relicId,
      price: RELICS[relicId].cost,
      bought: false,
    })),
    casings,
  };
}

export function buyShop(state, row, index, { cargoSlots, nextUid, pushLog }) {
  const offer = state.shop?.[row]?.[index];
  if (!offer || offer.bought) return;
  if (state.astrium < offer.price) {
    pushLog(`Need ${offer.price} Astrium`);
    return;
  }
  if (row === 'relics' && state.cargo.length >= cargoSlots) {
    pushLog('Cargo is full');
    return;
  }
  if (row === 'casings' && state.weapons.bank.length >= BANK_MAX) {
    pushLog('The crafted bay is full');
    return;
  }
  state.astrium -= offer.price;
  offer.bought = true;
  if (row === 'crew') {
    state.discard.push({ uid: nextUid('c'), defId: offer.defId, color: offer.color });
    pushLog(`Hired ${DEFS[offer.defId].name} · sent to discard`);
  } else if (row === 'casings') {
    const def = scaledCasing(offer.casingId, offer.level);
    state.weapons.bank.push({
      uid: nextUid('m'),
      kind: 'casing',
      id: offer.casingId,
      level: offer.level,
      cost: def.cost,
      oreType: null,
    });
    pushLog(`Bought ${def.name} casing lvl ${def.level}`);
  } else {
    state.cargo.push({ uid: nextUid('r'), id: offer.relicId, bearer: null });
    pushLog(`Bought ${RELICS[offer.relicId].name}`);
  }
}

export function retireCrew(state, uid, { amountText, pushLog }) {
  if (!state.shop || state.shop.retired || state.mode !== 'astrium') return;
  const index = state.hand.findIndex((card) => card.uid === uid);
  if (index < 0) return;
  const [card] = state.hand.splice(index, 1);
  const def = DEFS[card.defId];
  for (const relic of state.cargo) {
    if (relic.bearer === card.uid) relic.bearer = null;
  }
  state.energy += 1;
  state.astrium += def.cost;
  state.shop.retired = true;
  pushLog(`Retired ${def.name} · +1 energy · +${amountText(def.cost)} Astrium`);
}

export function shopThisRound(state) {
  return !!state && state.round % 3 === 0;
}

export function shopWaitText(state) {
  const left = (3 - (state.round % 3)) % 3;
  if (left === 0) return 'After this turn: Shop!';
  if (left === 1) return 'Shop in 1 Round';
  return 'Shop in 2 Rounds';
}
