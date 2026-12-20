// A single rent/fee field cannot represent introductory, seasonal or tiered
// rates. Check adjacent terms, not amounts explicitly labelled as another bill.
const nextCharge =
  /보\s*증\s*금|월\s*세|관\s*리\s*비|전기(?:료|세|비)?|가스비?|난방비?|수도(?:세|료|비)?|주차|청소비|중개(?:보수|수수료)|인터넷|이사\s*(?:비|지원)|입주\s*지원금|보증보험료|수리비|반려동물\s*(?:비|추가금)/u;
const introductory =
  /(?:첫|처음|최초|초기)\s*(?:\d{1,3}|한|두|세|네|다섯)?\s*(?:개?월|달|학기|[주년])|(?:한|두|세|네|\d{1,3})\s*(?:개?월|달|학기|년)\s*(?:만|한정|(?:이)?후|뒤|지나|동안은)|(?:둘째|두\s*번째|다음)\s*(?:달|학기|해)/u;
const promotion =
  /(?:반\s*값|절반|할인|할증|인상|인하|증액|감액|면제|프로모션|렌트\s*프리|일시\s*적|한시\s*적|선납\s*시|[0-9]\s*(?:%|퍼센트|프로)(?:\s|$|씩)|(?:여름|겨울|방학|학기\s*중|성수기|비수기)\s*(?:만|한정|에는|요금))/u;
const otherAmount =
  /(?:→|->|⇒|변경|조정|이후|부터|뒤|경우|추가|인상|인하)\s*[:：]?\s*(?:월\s*)?\d|\d\s*(?:천\s*만|만|천)?\s*원|\d\s*만(?=$|[\s.,)])/u;

export function variableCharge(text: string, start: number, end: number) {
  const before = text.slice(Math.max(0, start - 55), start).trimEnd();
  const prefix = before.split(/[\n;·]|[.!?]\s+|보증금|월세|관리비/u).at(-1) ?? "";
  if (introductory.test(prefix) || /(?:선납\s*시|할인(?:된|가)?|할증|한정)\s*$/u.test(prefix))
    return true;
  const after = text
    .slice(end, end + 280)
    .split(nextCharge, 1)[0]
    .replace(
      /(?:계약|임대|거주)\s*기간\s*:?\s*\d{1,3}\s*(?:개월|달|년)\s*만\s*(?:가능|허용)?/gu,
      " ",
    );
  // A separate parking fee, internet bill or moving allowance does not
  // change the base charge. An unlabelled second amount needs confirmation.
  return (
    introductory.test(after) ||
    promotion.test(after) ||
    otherAmount.test(after) ||
    /(?:이후|그\s*다음|(?:별도|추가)\s*부과)\s*(?:별도|협의|변동|적용|없음|무료|면제)/u.test(after)
  );
}

// Exact duration and a lower bound are different values. Only a single,
// unambiguous term is suitable for automatically filling in a contract.
export function leaseDuration(text: string) {
  const exact = new Set<number>(),
    minima = new Set<number>();
  let multiple = false;
  for (const m of text.matchAll(
    /(최소\s*(?:계약|거주|입주|임대)?\s*(?:기간)?|(?:계약|임대)\s*기간)\s*:?\s*(최소\s*)?(\d{1,3})\s*(개월|년)(?:\s*(\d{1,2})\s*개월)?/gu,
  )) {
    const tail = text
      .slice(m.index + m[0].length)
      .trimStart()
      .slice(0, 60);
    if (/(?:최대|최장)\s*$/u.test(text.slice(Math.max(0, m.index - 10), m.index))) continue;
    if (
      /^(?:이하|이내|미만|초과|까지|내지|[~∼～–—/-]|중\s*(?:선택|택)|또는|혹은|이나|이거나|(?:및|과|와|나|[·、,]|or|또는)?\s*(?:\d{1,3}\s*(?:개월|년)|최대\s*\d))/iu.test(
        tail,
      ) ||
      (m[5] && (m[4] !== "년" || Number(m[5]) >= 12))
    ) {
      multiple = true;
      continue;
    }
    const count = Number(m[3]) * (m[4] === "년" ? 12 : 1) + Number(m[5] ?? 0);
    if (count < 1 || count > 120) continue;
    const lowerBound = m[1].startsWith("최소") || m[2] || /^(?:이상|부터|\+)/u.test(tail);
    (lowerBound ? minima : exact).add(count);
  }
  const minimum = minima.size === 1 ? [...minima][0] : undefined;
  const term = !multiple && exact.size === 1 ? [...exact][0] : null;
  return {
    months: term !== null && (!minimum || term >= minimum) ? term : null,
    ...(minimum ? { minimumMonths: minimum } : {}),
  };
}
