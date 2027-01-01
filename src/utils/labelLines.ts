/** 圖上的方面名字太長就在「與」前面折成兩行（「生活自理／与适应」），雷達圖與九大能力关联图共用。 */
export function labelLines(name: string): string[] {
  const at = name.length > 4 ? name.indexOf('与') : -1;
  return at > 0 ? [name.slice(0, at), name.slice(at)] : [name];
}
