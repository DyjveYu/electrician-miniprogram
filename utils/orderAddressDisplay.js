const municipality = /^(北京市|天津市|上海市|重庆市)(?:[\s,，]*\1)+/;
const repeatedRegion = /^([\u4e00-\u9fff]{2,30}?(?:自治区|自治州|自治县|特别行政区|省|市|区|县|旗|盟))(?:[\s,，]*\1)+/;

// 历史快照没有结构化区划时，只处理起始位置完全重复的市区组合。
const repeatedCityDistrict = /^([\u4e00-\u9fff]{2,14}?(?:省|自治区)[\s,，]*)?([\u4e00-\u9fff]{2,12}?市[\s,，]*[\u4e00-\u9fff]{1,12}?(?:区|县))(?:[\s,，]*\2)+/;

function formatOrderAddress(order, removeRepeatedCityDistrict = false) {
  const address = order.address;
  const snapshot = order.service_address || (typeof address === 'string' ? address : '');
  if (typeof snapshot !== 'string' || !snapshot) return '';

  const region = typeof address === 'object' && address ? address : order.service_region;
  const parts = [region?.province, region?.city, region?.district]
    .map(part => typeof part === 'string' ? part.trim() : '')
    .filter(Boolean);

  const uniqueParts = parts.filter((part, index) => part !== parts[index - 1]);
  let detail = snapshot;
  let matched = 0;
  for (const part of uniqueParts) {
    if (!detail.startsWith(part)) break;
    matched++;
    do {
      detail = detail.slice(part.length);
    } while (detail.startsWith(part));
  }

  const prefix = uniqueParts.join('');
  if (matched > 0 && matched === uniqueParts.length) {
    const repeatedPrefixes = parts.flatMap((_, start) =>
      parts.slice(start).map((_, end) => parts.slice(start, start + end + 1).join(''))
    ).sort((a, b) => b.length - a.length);
    for (const repeated of repeatedPrefixes) {
      if (detail.startsWith(repeated)) {
        detail = detail.slice(repeated.length);
        break;
      }
    }
    return prefix + detail;
  }

  const formatted = snapshot.replace(municipality, '$1').replace(repeatedRegion, '$1');
  return removeRepeatedCityDistrict ? formatted.replace(repeatedCityDistrict, '$1$2') : formatted;
}

module.exports = { formatOrderAddress };
