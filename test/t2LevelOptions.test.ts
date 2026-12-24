import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import T2LevelOptions, { SHORT_HINTS, usesLevelRows } from '../src/components/T2LevelOptions';
import { KITV3_BANKS } from '../src/t2/kitv3';

/**
 * 生活自理功能量表的七個選項一行一個、說明縮短（客戶 2026-12-24）。縮短的字在畫面層、題庫不動：
 * 對照表的每個鍵都要對得到題庫的值，送出去的 `value` 就是題庫那一個。
 */

const ADL = KITV3_BANKS['SXK-ADL'];
const props = { code: 'SXK-ADL', itemKey: 'EA.1', options: ADL.options.main, chosen: undefined, ledo: true, disabled: false, onChoose: () => {} };

describe('縮短後的說明', () => {
  it('對照表的工具都在題庫裡；鍵剛好是那一支每個帶說明的選項的值', () => {
    for (const [code, hints] of Object.entries(SHORT_HINTS)) {
      const values = Object.values(KITV3_BANKS[code].options).flat().filter(o => o.hint).map(o => String(o.value));
      expect(Object.keys(hints).sort(), code).toEqual(values.sort());
    }
    expect(Object.keys(SHORT_HINTS['SXK-ADL'])).toHaveLength(7);
  });

  it('不比題庫原本的長', () => {
    for (const o of ADL.options.main) expect(SHORT_HINTS['SXK-ADL'][String(o.value)].length).toBeLessThanOrEqual(o.hint!.length + 1);
  });
});

describe('一行一個', () => {
  it('只有生活自理這一支換排法，其他工具（含 SNAP-IV 四個短選項）不變', () => {
    const hit = Object.values(KITV3_BANKS).filter(b => Object.values(b.options).some(usesLevelRows)).map(b => b.code);
    expect(hit).toEqual(['SXK-ADL']);
  });

  it('七列都在，標題是題庫原字、說明是縮短的；選中的那一列有標記', () => {
    const html = renderToStaticMarkup(createElement(T2LevelOptions, { ...props, chosen: 5 }));
    for (const o of ADL.options.main) {
      expect(html).toContain(`id="t2v3-opt-EA.1-${o.value}"`);
      expect(html).toContain(o.label);
      expect(html).toContain(SHORT_HINTS['SXK-ADL'][String(o.value)]);
    }
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/id="t2v3-opt-EA\.1-5" aria-pressed="true"/);
  });

  it('點哪一列就送題庫那個值', () => {
    const sent: Array<number | null> = [];
    const el = T2LevelOptions({ ...props, onChoose: v => sent.push(v) }) as ReactElement<{ children: ReactElement<{ onClick: () => void }>[] }>;
    for (const button of el.props.children) button.props.onClick();
    expect(sent).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });
});
