import React, { useState } from 'react';
import { Child, Gender } from '../types';
import { User, AlertCircle, Sparkles } from 'lucide-react';
import { calculateAgeMonth } from '../utils/dateUtils';
import { useToday } from '../utils/useToday';
import { APPLICABLE_RANGE_TEXT } from '../utils/birthDateOptions';
import { PROFILE_AGE_RANGE } from '../utils/profileAgeRange';
import BirthDateSelect from './BirthDateSelect';
import ChildExtraFields, { extrasOf, type ChildExtras } from './ChildExtraFields';
import { PRODUCT } from '../productConfig';
import { WORDING_1022 } from '../wording1022';
import { trFor, useLang } from '../i18n/lang';
import { formatAgeIn } from '../i18n/common';

interface ChildProfileFormProps {
  currentChild: Child | null;
  onSave: (child: Child) => void;
  /**
   * 電腦版建檔頁（2026-12-14）：`App.tsx` 把表單放進跟登入頁同一種左圖右表單的卡，
   * 標題由外面畫，這裡只留欄位（不畫自己的卡框與圖示標題）。欄位、id、檢查都不變。
   */
  bare?: boolean;
}

export default function ChildProfileForm({ currentChild, onSave, bare = false }: ChildProfileFormProps) {
  const [name, setName] = useState(currentChild?.name || '');
  // 三個下拉一開始都是空的，包括全新的檔案。
  //
  // 舊版預設在 3 歲：一個日期輸入框顯示一個預設值，讀起來還像個起始位置；
  // 但三個下拉一起預選好、底下再配一行「年龄：3岁 (36 个月)」，讀起來就是
  // 已經確認過的資料。家長只填了姓名就按下確認，那個猜出來的日子就變成孩子
  // 永久的生日 —— 而年齡決定篩查出哪一段的題目。修改檔案彈窗已經拒絕猜，
  // 同一個元件的兩個用法不該一個猜一個不猜。
  const [birthDate, setBirthDate] = useState<string>(() => currentChild?.birthDate || '');
  // 1022：新建檔案不預設男孩 —— 預設看起來像已經選好，選錯會帶進報告的稱呼與 T2 計分（2026-11-10 清單第 22 條）。B 照舊。
  const [gender, setGender] = useState<Gender | null>(currentChild?.gender ?? (PRODUCT.features.ui1022 ? null : 'boy'));
  // 补充资料（T2 v3 推薦規格 §2.1）只在有深度評估的產品問；B 的檔案不帶這幾欄
  const [extras, setExtras] = useState<ChildExtras>(() => extrasOf(currentChild));
  const [error, setError] = useState('');
  const today = useToday();
  const lang = useLang();
  const tr = trFor(lang);

  // Calculate age real-time；讀不出來是 null，不是某個看起來很正常的數字
  const calculatedAgeMonth = calculateAgeMonth(birthDate, today);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(tr('请输入儿童姓名', "Please enter your child's name."));
      return;
    }
    if (!birthDate) {
      setError(tr('请选择儿童出生日期', "Please choose your child's date of birth."));
      return;
    }
    if (gender === null) {
      setError(tr('请选择儿童性别', "Please choose your child's sex."));
      return;
    }
    if (calculatedAgeMonth === null) {
      setError(tr('出生日期无法识别，请重新选择（不能晚于今天）', "That date of birth can't be read. Please choose again (it can't be after today)."));
      return;
    }
    // 三個下拉已經選不到範圍外的日期了，這一條留著是因為 `birthDate` 也可能來自
    // 資料樣例或既有檔案 —— 表單的規則不該只靠輸入控制項擋。
    if (calculatedAgeMonth < PROFILE_AGE_RANGE.minMonths || calculatedAgeMonth > PROFILE_AGE_RANGE.maxMonths) {
      setError(PRODUCT.features.ui1022 ? tr('请选择正确的出生日期', 'Please choose a valid date of birth.') : `系统评估与量表适用范围为${APPLICABLE_RANGE_TEXT}，请选择正确的出生日期`);
      return;
    }
    setError('');
    // 先攤開既有檔案：表單沒管到的欄位（含之後新加的）不能因為存一次就被丟掉
    onSave({
      ...currentChild,
      ...(PRODUCT.features.tier2And3 ? extras : {}),
      name: name.trim(),
      birthDate,
      ageMonth: calculatedAgeMonth,
      gender
    });
  };

  return (
    <div className={bare ? 'w-full' : 'bg-white rounded-3xl border border-brand-stone p-6 md:p-8 max-w-2xl mx-auto shadow-sm'}>
      <div className={bare ? 'hidden' : 'flex items-center gap-3 mb-6'}>
        <div className="p-3 bg-brand-sage/70 rounded-2xl text-brand-moss">
          <User size={24} />
        </div>
        <div className="text-left">
          {/* 1022（使用者 2026-10-27）：標題改「待评估孩子的基本信息」，副標拿掉。 */}
          <h2 className="text-xl font-bold font-sans text-brand-forest">{PRODUCT.features.ui1022 ? tr(WORDING_1022.profile.formTitle, 'About your child') : '快捷登记受测儿童信息'}</h2>
          {!PRODUCT.features.ui1022 && (
            <p className="text-xs text-brand-charcoal/80 mt-0.5">登记出生日期，系统将自动换算实足月龄，匹配最佳神经发育评估量表</p>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="flex items-center gap-2 p-3.5 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-100 text-left">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className={bare ? 'grid grid-cols-1 gap-5 text-left' : 'grid grid-cols-1 md:grid-cols-2 gap-5 text-left'}>
          <div className="space-y-2">
            <label className="text-xs font-semibold text-brand-charcoal flex items-center gap-1.5">
              {tr('儿童姓名', "Child's name")} <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                id="child-name-input"
                type="text"
                placeholder={PRODUCT.features.ui1022 ? tr('例如：小宝', 'e.g. Lily') : '例如: 森森'}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                className="w-full pl-10 pr-4 py-3 bg-brand-cream/30 border border-brand-stone/60 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-moss/20 focus:border-brand-moss text-brand-charcoal transition"
              />
              <User className="absolute left-3.5 top-3.5 text-brand-charcoal/80" size={16} />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-brand-charcoal flex items-center gap-1.5">
              {tr('出生日期', 'Date of birth')} <span className="text-rose-500">*</span>
            </label>
            {/*
              這裡不傳 `storedBirthDate`：這張表單只在「還沒有孩子檔案」時出現
              （`App.tsx` 以 `!child` 判斷），沒有已存的生日要保住。放一個永遠是
              undefined 的 prop 在這裡，會讓人以為兩張表單都處理了「孩子滿 15 歲」
              那個情況，而實際上只有修改檔案彈窗處理了。
            */}
            <BirthDateSelect
              idPrefix="child-birthdate"
              value={birthDate}
              today={today}
              onChange={(next) => {
                setBirthDate(next);
                setError('');
              }}
            />

            {birthDate && calculatedAgeMonth !== null && (
              <div className="flex items-center gap-1.5 bg-brand-sage/10 rounded-xl p-2.5 border border-brand-stone/40 animate-fade-in">
                <Sparkles size={12} className="text-brand-moss" />
                <p className="text-xs text-brand-forest font-bold leading-none">
                  {tr('年龄：', 'Age: ')}
                  <span className="text-brand-clay text-xs ml-0.5">{formatAgeIn(lang, calculatedAgeMonth)}</span>
                  <span className="text-brand-charcoal/80 font-medium ml-1">{tr(`(${calculatedAgeMonth} 个月)`, `(${calculatedAgeMonth} months)`)}</span>
                </p>
              </div>
            )}
            {birthDate && calculatedAgeMonth === null && (
              <div className="flex items-center gap-1.5 bg-rose-50 rounded-xl p-2.5 border border-rose-100 animate-fade-in">
                <AlertCircle size={12} className="text-rose-500 shrink-0" />
                <p className="text-xs text-rose-700 font-bold leading-none">{tr('这个出生日期无法识别，请重新选择', "That date of birth can't be read. Please choose again.")}</p>
              </div>
            )}
            {/* 1022：不寫適用範圍（範圍外的孩子由評估面板另外說明，issue #82）。 */}
            {!PRODUCT.features.ui1022 && (
              <p className="text-xs text-brand-charcoal/80 leading-relaxed">系统适用范围为 {APPLICABLE_RANGE_TEXT}，超出范围的日期不会出现在选项中</p>
            )}
          </div>
        </div>

        <div className="space-y-2 text-left">
          <label className="text-xs font-semibold text-brand-charcoal block">{tr('儿童性别', 'Sex')}</label>
          <div className="grid grid-cols-2 gap-3">
            <button
              id="gender-btn-boy"
              type="button"
              onClick={() => setGender('boy')}
              className={`p-3.5 rounded-2xl border text-sm font-medium flex items-center justify-center gap-2 transition ${
                gender === 'boy'
                  ? 'border-brand-clay bg-brand-sand/50 text-brand-clay font-semibold shadow-sm'
                  : 'border-brand-stone/30 bg-brand-cream/20 hover:bg-brand-cream/50 text-brand-charcoal/80'
              }`}
            >
              <span>👦 {tr('男孩', 'Boy')}</span>
            </button>
            <button
              id="gender-btn-girl"
              type="button"
              onClick={() => setGender('girl')}
              className={`p-3.5 rounded-2xl border text-sm font-medium flex items-center justify-center gap-2 transition ${
                gender === 'girl'
                  ? 'border-rose-400 bg-rose-50/50 text-rose-700 font-semibold shadow-sm'
                  : 'border-brand-stone/30 bg-brand-cream/20 hover:bg-brand-cream/50 text-brand-charcoal/80'
              }`}
            >
              <span>👧 {tr('女孩', 'Girl')}</span>
            </button>
          </div>
        </div>

        {/* 1022：補充資料移到 T1 最後一步（issue #83），這裡不再問。 */}
        {PRODUCT.features.tier2And3 && !PRODUCT.features.ui1022 && <ChildExtraFields value={extras} onChange={setExtras} />}

        <button
          id="profile-submit-btn"
          type="submit"
          className="w-full py-3.5 bg-brand-forest hover:bg-brand-forest/90 text-white rounded-2xl text-sm font-semibold active:scale-[0.98] transition shadow-md shadow-brand-forest/10"
        >
          {tr('确认登记并开始评估', 'Save and start')}
        </button>
      </form>

    </div>
  );
}
