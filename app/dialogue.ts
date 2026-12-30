export function localAnswer(name: string, query: string) {
  const nums = (query.match(/-?\d+(?:\.\d+)?/g) || [])
    .map(Number)
    .filter(Number.isFinite);
  const first = nums[0],
    last = nums[nums.length - 1];
  if (nums.length >= 2 && /analyst|data|calcul|forecast/i.test(name)) {
    const delta = last - first;
    return (
      "First to last: " +
      first +
      " → " +
      last +
      ". Change: " +
      (delta > 0 ? "+" : "") +
      Number(delta.toFixed(3)) +
      (first
        ? " (" + ((delta / Math.abs(first)) * 100).toFixed(1) + "%)."
        : ". Percentage change is undefined from zero.") +
      "\nI treated the first and last numbers as comparable observations. Check units and time periods."
    );
  }
  if (/advocate/i.test(name))
    return (
      "Case for · " +
      query +
      "\nA small pilot could reveal demand before a full commitment. Track adoption and repeat use."
    );
  if (/skeptic|critic/i.test(name))
    return (
      "Challenge · " +
      query +
      "\nWhat would disprove the main assumption? Check for a seasonal effect or selection bias and compare with a control group."
    );
  if (/experiment/i.test(name))
    return (
      "Test · " +
      query +
      "\nChoose one comparison group. Define a primary metric, a budget cap and a stop date before launching."
    );
  if (/decision/i.test(name))
    return (
      "Provisional decision · " +
      query +
      "\nPilot first. The upside is a demand signal. The risk is mistaking early curiosity for retention. Compare repeat use against a baseline before expanding."
    );
  if (/research/i.test(name))
    return (
      "Research brief · " +
      query +
      "\nFind a primary source, a comparable baseline and one counterexample. Record dates, sample size and missing evidence. No external search was made."
    );
  if (/report/i.test(name))
    return (
      "Report outline · " +
      query +
      "\n1. Baseline and observed change\n2. Competing explanations and missing evidence\n3. Smallest next test, owner and deadline"
    );
  return (
    "Working brief · " +
    query +
    "\nDefine the outcome, list constraints, then set one measurable acceptance test. Use a connected provider for a tailored response."
  );
}
