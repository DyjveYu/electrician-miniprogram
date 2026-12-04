function addressParts(region) {
  const province = region.province || '';
  const city = region.city || '';
  const district = region.district || '';
  const municipality = province && province === city;
  const districtName = municipality && district.startsWith(city) && /[区县]$/.test(district)
    ? district.slice(city.length) : district;
  return { prefix: (municipality ? city : province + city), repeated: municipality ? province + city : '', district: districtName };
}

function detailOnly(region, value) {
  const detail = typeof value === 'string' ? value.trim() : '';
  const { prefix, repeated, district } = addressParts(region);
  if (!prefix || !district) return detail;
  const leadingRegion = repeated && detail.startsWith(repeated) ? repeated : prefix;
  const afterRegion = detail.startsWith(leadingRegion) ? detail.slice(leadingRegion.length).trimStart() : null;
  if (afterRegion === null) return detail;
  const shortDistrict = district.replace(/[区县]$/, '');
  const abbreviated = shortDistrict !== district && shortDistrict.length >= 2 && afterRegion.startsWith(shortDistrict)
    && !/^[路街巷道]/.test(afterRegion.slice(shortDistrict.length));
  const matched = afterRegion.startsWith(district) ? district : abbreviated ? shortDistrict : '';
  return matched ? afterRegion.slice(matched.length).trimStart() || detail : detail;
}

function formatAddress(region, value) {
  const { prefix, district } = addressParts(region);
  const detail = detailOnly(region, value);
  return prefix && detail.startsWith(prefix) ? detail : prefix + district + detail;
}

module.exports = { detailOnly, formatAddress };
