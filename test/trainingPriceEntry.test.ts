import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import TrainingPage from '../src/components/training/TrainingPage';
import { TRAINING_PASS } from '../src/t2/trainingCopy';

/** 使用者 2026-12-28：買了家庭訓練之後就看不到服務價格 —— 訓練頁頂端一直有入口。 */
const render = (endsOn: string | null, active = true, onOpenPlans: (() => void) | undefined = () => {}) =>
  renderToStaticMarkup(createElement(TrainingPage, {
    onBookService: () => {}, onGoToT2: () => {}, onOpenPlans, trainingPass: { active, endsOn, lastEndsOn: endsOn },
  }));

describe('買過家庭訓練的家長看得到價格', () => {
  it('離到期還很久也有「服务价格 · 续费」', () => {
    const html = render('2099-01-01');
    expect(html).toContain('id="training-pass-prices"');
    expect(html).toContain(TRAINING_PASS.prices);
  });

  it('沒有使用權、沒有方案頁可去時不出這一顆', () => {
    expect(render('2020-01-01', false)).not.toContain('training-pass-prices');
    // 免費期沒有到期日：頂端那一條本來就不畫
    expect(render(null)).not.toContain('training-pass-prices');
  });

  it('App 把方案頁接給訓練頁；方案頁對買過的家長寫「续费」', () => {
    expect(readFileSync('src/App.tsx', 'utf8')).toContain("onOpenPlans={() => setCurrentView('training_plan')}");
    const page = readFileSync('src/components/training/TrainingPlanPage.tsx', 'utf8');
    expect(page.match(/payLabel/g)!.length).toBe(3);
  });
});
