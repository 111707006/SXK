import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { HANDOFF_CARD } from '../src/handoff/handoffCopy';

/**
 * 只用邮箱登入的家長按 B 報告頁的交接卡（ADR-0023、ADR-0009）：伺服器回 409 `PHONE_REQUIRED`，
 * 卡上直接出「绑定手机号」的表單（同一個 AccountBinding，只綁手機號），綁好接著前往。綁定是選擇性的：
 * 只有要到 A 做深度評估時才問。專案沒有 jsdom，畫面只能讀原始碼。
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('交接卡：沒有手機號就先在卡上綁一支', () => {
  const card = read('src/components/HandoffCard.tsx');

  it('認 409 PHONE_REQUIRED，畫只綁手機號的 AccountBinding，綁好再走一次 go()', () => {
    expect(card).toMatch(/resp\.status === 409 && data\?\.code === 'PHONE_REQUIRED'/);
    expect(card).toMatch(/<AccountBinding[\s\S]*?only="phone"[\s\S]*?startOpen[\s\S]*?onBound=\{\(\) => void go\(\)\}/);
  });

  it('提示句不寫品牌名，名字由伺服器給', () => {
    expect(HANDOFF_CARD.needPhone('甲')).toContain('到甲需要用手机号登录');
    expect(HANDOFF_CARD.needPhone('甲')).toContain('请先绑定手机号');
  });

  it('伺服器的那句也叫家長先綁定，不再說「无法带过去」', () => {
    const routes = read('src/handoff/routes.ts');
    expect(routes).toContain("'请先绑定手机号，再前往深度评估。'");
    expect(routes).not.toContain('暂时无法带过去');
  });

  it('個人頁的綁定區塊畫法不變（不帶 only／bare）', () => {
    const app = read('src/App.tsx');
    expect(app).toMatch(/<AccountBinding token=\{authToken\} \/>/);
  });
});
