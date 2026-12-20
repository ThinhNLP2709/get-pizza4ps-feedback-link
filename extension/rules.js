// Shared by the isolated content script and the extension's side panel.
const orderRules = (() => {
  const orderPattern = /^[a-f0-9]{24}$/i;
  const surveyPattern = /^https:\/\/(?:feedback\.pizza4ps\.com|fb\.pizza4ps\.(?:com|io))\/feedback-delivery\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/?$/i;

  function orderId(input) {
    const value = typeof input === 'string' ? input.trim() : '';
    if (orderPattern.test(value)) return value.toLowerCase();
    if (!/^https:\/\/delivery\.pizza4ps\.com\/tracking\/?\?/i.test(value)) return null;
    const ids = new URL(value).searchParams.getAll('orderId');
    return ids.length === 1 && orderPattern.test(ids[0]) ? ids[0].toLowerCase() : null;
  }

  function isCSA(location) {
    return location.origin === 'https://bo.pizza4ps.com' && /^\/deli\/csa\/?$/.test(location.pathname);
  }

  function isSurvey(value) {
    return typeof value === 'string' && surveyPattern.test(value);
  }

  function identifyDetail(text) {
    return text.trim().match(/^Order Detail\s*#\s*([0-9a-f]{24})\b/i)?.[1].toLowerCase() ?? null;
  }

  function result(id, title, candidates) {
    if (!orderPattern.test(id) || identifyDetail(title) !== id) return { state: 'mismatch' };
    const links = new Set(candidates.filter(isSurvey));
    if (links.size > 1) return { state: 'ambiguous' };
    if (!links.size) return { state: 'missing' };
    return { state: 'found', url: [...links][0] };
  }
  return { orderId, isCSA, isSurvey, identifyDetail, result };
})();
