/** A space parts Han from Latin letters and digits, and never Han from Han. */
export const after = (verb: string, value: string) =>
  /^\p{Script=Han}/u.test(value) ? `${verb}${value}` : `${verb} ${value}`;
