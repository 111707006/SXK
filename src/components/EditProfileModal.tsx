import React, { useState } from 'react';
import { Child, Gender } from '../types';
import { X, User, AlertCircle, Save, Trash2, Sparkles } from 'lucide-react';
import { calculateAgeMonth } from '../utils/dateUtils';
import { useToday } from '../utils/useToday';
import { APPLICABLE_RANGE_TEXT } from '../utils/birthDateOptions';
import { PROFILE_AGE_RANGE } from '../utils/profileAgeRange';
import BirthDateSelect from './BirthDateSelect';
import ChildExtraFields, { extrasOf, type ChildExtras } from './ChildExtraFields';
import { PRODUCT } from '../productConfig';
import { trFor, useLang } from '../i18n/lang';
import { formatAgeIn } from '../i18n/common';

interface EditProfileModalProps {
  child: Child;
  onSave: (updatedChild: Child) => void;
  onClose: () => void;
  onResetAll: () => void;
}

export default function EditProfileModal({ child, onSave, onClose, onResetAll }: EditProfileModalProps) {
  const storedBirthDate = child.birthDate || '';
  const [name, setName] = useState(child.name);
  // 只有月齡的舊檔案不反推一個生日填進去 —— 那是猜的，而且會隨著今天一天一天往後
  // 滑；家長哪一天按下保存，那個猜出來的日子就變成孩子永久的生日。
  const [birthDate, setBirthDate] = useState<string>(storedBirthDate);
  const [gender, setGender] = useState<Gender>(child.gender);
  const [extras, setExtras] = useState<ChildExtras>(() => extrasOf(child));
  const [error, setError] = useState('');
  const today = useToday();
  // 雙語（`T1_BILINGUAL`）：中文那一半就是原本的字，開關關著一字不變。
  const lang = useLang();
  const tr = trFor(lang);

  // Calculate age real-time；讀不出來是 null，不是某個看起來很正常的數字
  const calculatedAgeMonth = calculateAgeMonth(birthDate, today);
  const birthDateChanged = birthDate !== storedBirthDate;
  const outOfRange =
    calculatedAgeMonth !== null &&
    (calculatedAgeMonth < PROFILE_AGE_RANGE.minMonths || calculatedAgeMonth > PROFILE_AGE_RANGE.maxMonths);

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
    if (calculatedAgeMonth === null) {
      setError(tr('出生日期无法识别，请重新选择（不能晚于今天）', "That date of birth can't be read. Please choose again (it can't be after today)."));
      return;
    }
    // 適用範圍是用來擋**打錯的生日**的，不是用來擋孩子長大的。實足月齡會隨時間
    // 走，孩子滿 15 歲的那天就會越過上限 —— 若連沒改生日的存檔都一起擋掉，家長
    // 從此連改個名字都做不到，只剩下「重置檔案與所有測評成績」這條毀滅性的路。
    if (outOfRange && birthDateChanged) {
      setError(PRODUCT.features.ui1022 ? tr('请选择正确的出生日期', 'Please choose a valid date of birth.') : `系统评估适用范围为${APPLICABLE_RANGE_TEXT}`);
      return;
    }
    setError('');
    // 先攤開既有檔案：這張表沒管到的欄位不能因為改個名字就被丟掉
    onSave({
      ...child,
      ...(PRODUCT.features.tier2And3 ? extras : {}),
      name: name.trim(),
      birthDate,
      ageMonth: calculatedAgeMonth,
      gender,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Dark overlay backdrop */}
      <div 
        className="absolute inset-0 bg-brand-forest/40 backdrop-blur-sm transition-opacity" 
        onClick={onClose}
      />

      {/* Modal content box */}
      <div className="relative bg-white w-full max-w-md rounded-3xl border border-brand-stone p-6 shadow-2xl animate-fade-in z-10 text-left">
        
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-brand-sage/40 rounded-xl text-brand-moss">
              <User size={18} />
            </div>
            <h3 className="text-base font-extrabold text-brand-forest">{tr('修改儿童成长档案', "Edit your child's profile")}</h3>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-brand-charcoal/80 hover:text-brand-charcoal transition cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4.5">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-100">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Child Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-brand-charcoal">{tr('儿童姓名', "Child's name")}</label>
            <div className="relative">
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                className="w-full pl-9 pr-3 py-2.5 bg-brand-cream/20 border border-brand-stone/60 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-brand-moss/20 focus:border-brand-moss text-brand-charcoal transition"
                placeholder={tr('请输入姓名或昵称', 'Name or nickname')}
              />
              <User className="absolute left-3 top-3 text-brand-charcoal/80" size={14} />
            </div>
          </div>

          {/* Child Birth Date */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-brand-charcoal">{tr('出生日期', 'Date of birth')}</label>
            <BirthDateSelect
              idPrefix="edit-birthdate"
              size="sm"
              value={birthDate}
              today={today}
              storedBirthDate={storedBirthDate}
              onChange={(next) => {
                setBirthDate(next);
                setError('');
              }}
            />
            {!storedBirthDate && (
              <p className="text-xs text-brand-clay font-bold leading-relaxed mt-1">
                {tr('这份档案还没有出生日期，请补上，系统才能自动换算实足月龄', "This profile doesn't have a date of birth yet. Please add it so your child's age can be worked out.")}
              </p>
            )}
            {birthDate && calculatedAgeMonth !== null && (
              <div className="flex items-center gap-1.5 bg-brand-sage/10 rounded-xl p-2 border border-brand-stone/40 animate-fade-in mt-1.5">
                <Sparkles size={11} className="text-brand-moss" />
                <p className="text-xs text-brand-forest font-bold leading-none">
                  {tr('年龄：', 'Age: ')}
                  <span className="text-brand-clay text-xs ml-0.5">{formatAgeIn(lang, calculatedAgeMonth)}</span>
                  <span className="text-brand-charcoal/80 font-medium ml-1">{tr(`(${calculatedAgeMonth} 个月)`, `(${calculatedAgeMonth} months)`)}</span>
                </p>
              </div>
            )}
            {birthDate && calculatedAgeMonth === null && (
              <div className="flex items-center gap-1.5 bg-rose-50 rounded-xl p-2 border border-rose-100 animate-fade-in mt-1.5">
                <AlertCircle size={11} className="text-rose-500 shrink-0" />
                <p className="text-xs text-rose-700 font-bold leading-none">{tr('这个出生日期无法识别，请重新选择', "That date of birth can't be read. Please choose again.")}</p>
              </div>
            )}
            {outOfRange && !birthDateChanged && (
              <p className="text-xs text-brand-clay font-bold leading-relaxed mt-1.5">
                {tr('目前的实足月龄已超出量表适用范围，档案仍可修改，但暂时无法开始新的筛查', "Your child is now older than the age range these questions cover. You can still edit the profile, but a new screening can't be started for now.")}
              </p>
            )}
            {!PRODUCT.features.ui1022 && (
              <p className="text-xs text-brand-charcoal/80 leading-relaxed mt-1">系统适用范围为 {APPLICABLE_RANGE_TEXT}</p>
            )}
          </div>

          {/* Gender selection */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-brand-charcoal">{tr('儿童性别', 'Sex')}</label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setGender('boy')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  gender === 'boy'
                    ? 'border-brand-clay bg-brand-sand/30 text-brand-clay'
                    : 'border-brand-stone/30 bg-brand-cream/10 hover:bg-brand-cream/35 text-brand-charcoal/80'
                }`}
              >
                <span>👦 {tr('男孩', 'Boy')}</span>
              </button>
              <button
                type="button"
                onClick={() => setGender('girl')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  gender === 'girl'
                    ? 'border-rose-400 bg-rose-50/40 text-rose-700'
                    : 'border-brand-stone/30 bg-brand-cream/10 hover:bg-brand-cream/35 text-brand-charcoal/80'
                }`}
              >
                <span>👧 {tr('女孩', 'Girl')}</span>
              </button>
            </div>
          </div>

          {/* 1022：補充資料移到 T1 最後一步（issue #83），這裡不再問。 */}
        {PRODUCT.features.tier2And3 && !PRODUCT.features.ui1022 && <ChildExtraFields value={extras} onChange={setExtras} />}

          {/* Buttons Footer */}
          <div className="pt-3 flex flex-col gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 bg-brand-beige/40 hover:bg-brand-beige/70 border border-brand-stone/50 text-brand-charcoal font-bold rounded-xl text-xs transition active:scale-95 cursor-pointer text-center"
              >
                {tr('取消', 'Cancel')}
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 bg-brand-forest hover:bg-brand-forest/95 text-white font-bold rounded-xl text-xs transition active:scale-95 flex items-center justify-center gap-1 shadow-md shadow-brand-forest/10 cursor-pointer"
              >
                <Save size={13} />
                {tr('保存修改', 'Save changes')}
              </button>
            </div>

            {/* Separator */}
            <div className="relative flex py-2 items-center">
              <div className="flex-grow border-t border-dashed border-brand-stone/40"></div>
              <span className="flex-shrink mx-2 text-xs text-brand-charcoal/80 font-semibold">{PRODUCT.features.ui1022 ? tr('谨慎操作', 'Careful') : '危险区域'}</span>
              <div className="flex-grow border-t border-dashed border-brand-stone/40"></div>
            </div>

            {/* Reset data danger action */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onResetAll();
              }}
              className="w-full py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 size={11} />
              {PRODUCT.features.ui1022 ? tr('清除档案与所有评估结果', 'Delete the profile and all results') : '重置档案与所有测评成绩'}
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}
