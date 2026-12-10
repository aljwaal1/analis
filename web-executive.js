import { comparisonNotice } from './mobile/src/executive-view.js';
import { arabicNumberFormat } from './mobile/src/display-format.js';
import { analyzePeriod, comparePeriods, normalizeLabel, previousComparablePeriod } from './mobile/src/executive-engine.js';

function canonicalStatement(input) {
 const s=normalizeLabel(input);
 if (/^(?:income|income statement|profit and loss|profit or loss|قائمه الدخل|قائمه الارباح والخسائر)$/.test(s)) return 'income';
 if (/^(?:balance|balance sheet|statement of financial position|financial position|الميزانيه|الميزانيه العموميه|قائمه المركز المالي|المركز المالي)$/.test(s)) return 'balance';
 if (/^(?:cashflow|cash flows?|cash flow statement|statement of cash flows?|(?:قائمه )?(?:صافي )?(?:التدفقات|التدفق) النقديه?)$/.test(s)) return 'cashflow';
 return '';
}

export function overview(rows, period) {
 const inputs=rows.map(row=>({...row,statement:canonicalStatement(row.statement),cashflowType:row.cashflow}));
 const previous=previousComparablePeriod(inputs,period);
 return {now:analyzePeriod(inputs,period),previous,delta:previous?comparePeriods(inputs,period,previous):null};
}

const choices={
 revenue:['إجمالي الإيرادات','إجمالي الإيرادات المحددة'],
 expenses:['إجمالي المصروفات','إجمالي المصروفات المحددة'],
 grossProfit:['مجمل الربح','الإيرادات ناقص تكلفة المبيعات'],
 operatingProfit:['الربح التشغيلي','مجمل الربح ناقص المصروفات التشغيلية'],
 profit:['نتيجة الفترة','النتيجة المبلّغ عنها أو الفرق التقديري بين الإيرادات والمصروفات'],
 profitMargin:['هامش الربح','نتيجة الفترة ÷ الإيرادات'],
 cash:['رصيد النقدية','الرصيد الوارد في المركز المالي'],
 workingCapital:['رأس المال العامل','الأصول المتداولة ناقص الالتزامات المتداولة'],
 operatingCash:['التدفق النقدي التشغيلي','صافي التدفقات من التشغيل'],
 debt:['المديونية','الدين المحدد، لا إجمالي الالتزامات']
};
const numbers=arabicNumberFormat({maximumFractionDigits:2});
const show=(value,unit='')=>Number.isFinite(value)?numbers.format(value)+(unit?' '+unit:''):'—';
const el=(tag,value)=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;return e};

export function render(rows,period,root) {
 const {now,previous,delta}=overview(rows,period);
 if (now.status!=='ok') {
  root.replaceChildren(el('p',now.status==='mixed-currency'?'الفترة تتضمن عملات متعددة. لا يجمع المحرك العملات المختلفة.':'لا توجد بيانات لهذه الفترة.'));
  return;
 }
 const note=el('p',(delta?.comparable?'المقارنة مع '+previous+'. ':'')+comparisonNotice(delta)+' الرمز «—» لا يعني صفرًا.');
 const cards=el('div');cards.className='cards';
 for(const [key,[label,detail]] of Object.entries(choices)){
  const card=el('article');card.className='card';
  const item=delta?.metrics[key],pct=key==='profitMargin',unit=pct?'٪':now.currency;
  const movement={up:'↑ ارتفاع',down:'↓ انخفاض',flat:'↔ ثابت'}[item?.direction];
  card.append(el('span',label),el('strong',show(now.metrics[key],unit)),el('small',detail),el('small','السابق: '+show(item?.previous,unit)));
  if(movement)card.append(el('small',movement+': '+show(item.change,pct?'نقطة مئوية':unit)+(Number.isFinite(item.percent)&&!pct?' ('+show(item.percent,'٪')+')':'')));
  cards.append(card);
 }
 root.replaceChildren(note,cards);
}
