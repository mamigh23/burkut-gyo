// src/search.ts
var STOP_WORDS = /* @__PURE__ */ new Set(["de", "da", "ile", "ve", "bir", "olan", "icin", "i\xE7in", "alt\u0131", "altinda", "alt\u0131nda", "kadar", "en", "fazla", "milyon", "tl"]);
function fold(value) {
  return value.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "");
}
function parseQuery(q) {
  const raw = q.toLocaleLowerCase("tr-TR").trim();
  const maxPriceMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*milyon\s*(?:alt[ıi](?:nda)?|kadar)/u);
  const maxPrice = maxPriceMatch ? Number(maxPriceMatch[1].replace(",", ".")) * 1e6 : null;
  const terms = fold(raw.replace(/[’']/g, " ").replace(/[.,!?]/g, " ")).split(/\s+/u).filter((term) => term && !STOP_WORDS.has(term) && !(maxPriceMatch && /^\d+(?:[.,]\d+)?$/u.test(term)));
  return { terms, maxPrice };
}
function searchableText(listing) {
  return fold([listing.title, listing.property, listing.city, listing.district, listing.neighborhood, listing.rooms, (listing.features ?? []).join(" "), listing.loan ?? "", listing.deed ?? "", listing.description ?? ""].join(" "));
}
function filterListings(listings, params) {
  const { terms, maxPrice: queryMaxPrice } = parseQuery(params.q ?? "");
  const maxPrice = params.maxPrice ?? queryMaxPrice;
  const text = /* @__PURE__ */ new Map();
  const filtered = listings.filter((listing) => {
    if (params.statuses?.length && !params.statuses.includes(listing.status ?? "active")) return false;
    if (params.type && params.type !== "T\xFCm\xFC" && listing.type !== params.type) return false;
    if (params.property && params.property !== "T\xFCm\xFC" && listing.property !== params.property) return false;
    if (params.district && params.district !== "T\xFCm\xFC" && fold(listing.district) !== fold(params.district)) return false;
    if (params.neighborhood && params.neighborhood !== "T\xFCm\xFC" && fold(listing.neighborhood) !== fold(params.neighborhood)) return false;
    if (params.rooms && params.rooms !== "T\xFCm\xFC" && fold(listing.rooms) !== fold(params.rooms)) return false;
    if (params.floor && params.floor !== "T\xFCm\xFC" && (listing.floor ?? "Belirtilmemi\u015F") !== params.floor) return false;
    if (params.deed && params.deed !== "T\xFCm\xFC" && (listing.deed ?? "Belirtilmemi\u015F") !== params.deed) return false;
    if (params.minPrice != null && listing.price < params.minPrice) return false;
    if (maxPrice != null && listing.price > maxPrice) return false;
    if (params.minArea != null && listing.area < params.minArea) return false;
    if (params.maxArea != null && listing.area > params.maxArea) return false;
    if (params.loanOnly && listing.loan !== "Krediye uygun") return false;
    if (params.group && !(listing.groups ?? []).includes(params.group)) return false;
    if (!terms.length) return true;
    let haystack = text.get(listing);
    if (haystack === void 0) {
      haystack = searchableText(listing);
      text.set(listing, haystack);
    }
    return terms.every((term) => haystack.includes(term));
  });
  if (params.sort === "price-asc") return [...filtered].sort((a, b) => a.price - b.price);
  if (params.sort === "price-desc") return [...filtered].sort((a, b) => b.price - a.price);
  return filtered;
}
function paginate(items, cursor = 0, limit = 50) {
  const start = Math.max(0, Math.min(cursor, items.length));
  const end = Math.min(start + limit, items.length);
  return { items: items.slice(start, end), total: items.length, nextCursor: end < items.length ? end : null };
}
export {
  filterListings,
  paginate,
  parseQuery
};
