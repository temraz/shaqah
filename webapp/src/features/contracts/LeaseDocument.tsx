// The lease itself, in Arabic, built from the contract fields.
// Template follows the Egyptian Civil Code rules for leases (articles 558 and after), which govern
// every lease signed since Law 4 of 1996 (amended in 2025). Have a lawyer review it before real use.
import { addMonths, dateLabel, num } from '@/lib/format';
import { planMonths } from '@/lib/choices';
import { translate } from '@/i18n';
import type { Apartment, Contract } from '@/api/types';

const UTIL_AR: Record<string, string> = {
  Electricity: 'الكهرباء',
  Water: 'المياه',
  Gas: 'الغاز الطبيعي',
  Internet: 'الإنترنت والتليفون',
  'Building maintenance': 'مصاريف صيانة العقار واتحاد الشاغلين',
};
const COND_AR: Record<string, string> = { New: 'جديد', Good: 'بحالة جيدة', Used: 'مستعمل' };
const CHECKIN_AR: Record<string, string> = { New: 'جديد', Good: 'بحالة جيدة', 'Needs repair': 'محتاج إصلاح' };

const blank = (v: string | undefined | null, w = 'w-40') => (v && v.trim() ? <b>{v}</b> : <span className={`inline-block ${w} border-b border-dotted border-muted align-bottom`}>&nbsp;</span>);

const blankNum = (v: number | null | undefined, w = 'w-16') => blank(v != null ? num(v) : '', w);

function endOf(c: Contract) {
  if (!c.start || !c.months) return '';
  const d = addMonths(c.start, c.months);
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day - 1);
}

/** Signature boxes with each party's name (blank until filled in). */
function Signatures({ parties, className }: { parties: [string, string][]; className?: string }) {
  return (
    <div className={`lease-signatures grid gap-6 text-center ${parties.length === 3 ? 'grid-cols-3' : 'grid-cols-2'} ${className ?? ''}`}>
      {parties.map(([role, name]) => (
        <div key={role}>
          <div className="font-bold">{role}</div>
          <div className="mt-1 min-h-[28px] text-small">الاسم: {name?.trim() ? <b>{name}</b> : <span className="inline-block w-32 border-b border-dotted border-muted align-bottom">&nbsp;</span>}</div>
          <div className="mt-10 border-t border-dotted border-muted pt-1 text-small text-muted">التوقيع</div>
        </div>
      ))}
    </div>
  );
}

/** `paper` is the print/PDF copy: the annex starts its own page there, so it drops the on-screen divider. */
export function LeaseDocument({ c, a, paper }: { c: Contract; a: Apartment; paper?: boolean }) {
  const ar = (s: string) => translate('ar', s);
  const items = c.inventory ?? [];
  const total = items.reduce((s, i) => s + i.value * i.qty, 0);
  const utilities = (c.utilities ?? []).map((u) => UTIL_AR[u] ?? u);
  const furnished = items.length > 0;
  const checkin = c.checkin ?? [];
  return (
    <article dir="rtl" lang="ar" className="font-arabic pb-4 text-[14px] leading-[2] text-ink">
      <img src="/brand/wordmark.png" alt="شقة" className="mx-auto mb-3 h-12 w-auto" />
      <h2 className="text-center text-[20px] font-bold">عقد إيجار {furnished ? 'شقة مفروشة' : 'شقة'} للسكن</h2>
      <p className="text-center text-small text-muted">خاضع لأحكام القانون المدني والقانون رقم 4 لسنة 1996 وتعديلاته</p>

      <p className="mt-4">
        إنه في يوم {blank(dateLabel('ar', c.created_at ?? c.start))} تحرر هذا العقد بين كل من:
      </p>
      <p>
        <b>أولاً:</b> السيد/ة {blank(c.landlord_name)}، الرقم القومي {blank(c.landlord_id_no)}، والمقيم/ة في {blank(c.landlord_address, 'w-56')}.
        <span className="text-muted"> (طرف أول - مؤجر)</span>
      </p>
      <p>
        <b>ثانياً:</b> السيد/ة {blank(c.tenant_name)}، الرقم القومي {blank(c.tenant_id_no)}، والمقيم/ة في {blank(c.tenant_address, 'w-56')}، رقم الموبايل {blank(c.tenant_phone)}.
        <span className="text-muted"> (طرف ثاني - مستأجر)</span>
      </p>

      <h3 className="mt-4 font-bold">تمهيد</h3>
      <p>
        يمتلك الطرف الأول {ar(a.unit_type || 'Apartment')} الكائنة في {blank(c.unit_desc, 'w-64')}، بمنطقة {ar(a.area_name)}، ومساحتها {a.sqm ?? '—'} متر مربع تقريباً،
        وتتكون من {a.beds} غرف نوم و{a.baths} حمام و{a.receptions} ريسبشن{furnished ? '، ومؤجرة بالمنقولات المبينة في الملحق رقم (1)' : ''}. وقد رغب الطرف الثاني في استئجارها للسكن، وبعد أن أقر الطرفان بأهليتهما للتعاقد اتفقا على ما يلي:
      </p>

      <ol className="mt-2 list-none space-y-2 p-0">
        <li>
          <b>البند الأول:</b> يعتبر التمهيد السابق وملحق المنقولات جزءاً لا يتجزأ من هذا العقد.
        </li>
        <li>
          <b>البند الثاني (الغرض):</b> أجر الطرف الأول للطرف الثاني الشقة المذكورة بغرض استعمالها سكناً خاصاً له ولأسرته فقط، ولا يجوز تغيير هذا الغرض.
        </li>
        <li>
          <b>البند الثالث (المدة):</b> مدة هذا العقد {blankNum(c.months || null)} شهراً تبدأ من {blank(c.start ? dateLabel('ar', c.start) : '')} وتنتهي في {blank(endOf(c) ? dateLabel('ar', endOf(c)) : '')}، وينتهي العقد بانتهاء مدته دون حاجة إلى تنبيه أو إنذار، ولا يتجدد إلا بعقد مكتوب جديد يتفق فيه الطرفان على الأجرة والمدة.
        </li>
        <li>
          <b>البند الرابع (الأجرة):</b> الأجرة الشهرية مبلغ {blank(c.rent ? num(c.rent) : '')} جنيه مصري، {planMonths(c.pay_every) === 1 ? <>تدفع مقدماً في موعد أقصاه يوم {blankNum(c.pay_day)} من كل شهر،</> : <>تدفع مقدماً كل {planMonths(c.pay_every) === 3 ? 'ثلاثة' : 'ستة'} شهور بمبلغ {blank(c.rent ? num(c.rent * planMonths(c.pay_every)) : '')} جنيه عن كل دفعة، في موعد أقصاه يوم {blankNum(c.pay_day)} من أول شهر في كل دفعة،</>} نقداً بإيصال أو بتحويل بنكي أو إنستاباي، ويثبت السداد على منصة شقة. {(c.increase_pct ?? 0) > 0 && c.months > 12 ? <>وتزاد الأجرة بنسبة {c.increase_pct}% في بداية كل سنة إيجارية.</> : null}
        </li>
        <li>
          <b>البند الخامس (التأمين):</b> دفع الطرف الثاني مبلغ {blankNum(c.deposit, 'w-40')} جنيه مصري كتأمين، لا يجوز احتسابه من الأجرة، ويرد إليه عند انتهاء العقد وتسليم الشقة بعد خصم قيمة أي تلفيات أو مستحقات.
        </li>
        <li>
          <b>البند السادس (التأجير من الباطن):</b> لا يجوز للطرف الثاني التنازل عن الإيجار أو التأجير من الباطن أو تمكين الغير من الشقة بأي صورة إلا بموافقة كتابية من الطرف الأول (المادة 593 من القانون المدني).
        </li>
        <li>
          <b>البند السابع (المرافق):</b> يلتزم الطرف الثاني بسداد استهلاك {utilities.length ? utilities.join(' و') : blank('')} طوال مدة العقد، وتقديم ما يفيد السداد عند الطلب.
        </li>
        <li>
          <b>البند الثامن (الصيانة):</b> يلتزم الطرف الأول بالترميمات الضرورية للانتفاع بالشقة (المادة 567)، ويلتزم الطرف الثاني بالترميمات البسيطة الناتجة عن الاستعمال العادي (المادة 582)، ولا يجوز له إجراء أي تعديل في الشقة إلا بموافقة كتابية من الطرف الأول.
        </li>
        {furnished && (
          <li>
            <b>البند التاسع (المنقولات):</b> استلم الطرف الثاني المنقولات المبينة في الملحق رقم (1) بحالة جيدة وقيمتها الإجمالية {num(total)} جنيه مصري، ويلتزم بالمحافظة عليها وردها عند انتهاء العقد بالحالة التي استلمها عليها إلا ما يهلك بسبب الاستعمال العادي (المادة 591)، ويلتزم بقيمة ما يتلف أو يفقد منها.
          </li>
        )}
        <li>
          <b>البند {furnished ? 'العاشر' : 'التاسع'} (التأخر في السداد):</b> إذا تأخر الطرف الثاني في سداد الأجرة لمدة {blankNum(c.late_months)} شهر متتالية يعتبر العقد مفسوخاً من تلقاء نفسه دون حاجة إلى تنبيه أو إنذار أو حكم قضائي، ويلتزم بإخلاء الشقة وسداد المتأخرات.
        </li>
        <li>
          <b>البند {furnished ? 'الحادي عشر' : 'العاشر'} (الإنهاء المبكر):</b> يجوز لأي من الطرفين إنهاء العقد قبل انتهاء مدته بشرط إخطار الطرف الآخر كتابةً قبل {blankNum(c.notice_days)} يوماً على الأقل.
        </li>
        <li>
          <b>البند {furnished ? 'الثاني عشر' : 'الحادي عشر'} (التسليم):</b> يلتزم الطرف الثاني عند انتهاء العقد بتسليم الشقة {furnished ? 'ومنقولاتها ' : ''}بالحالة التي استلمها عليها، خالية من الأشخاص والأشياء، ويلتزم بأجرة المثل عن كل يوم تأخير في التسليم.
        </li>
        <li>
          <b>البند {furnished ? 'الثالث عشر' : 'الثاني عشر'} (الاختصاص):</b> تختص {blank(c.court, 'w-56')} بنظر أي نزاع ينشأ عن هذا العقد.
        </li>
        <li>
          <b>البند {furnished ? 'الرابع عشر' : 'الثالث عشر'}:</b> تحرر هذا العقد من نسختين، بيد كل طرف نسخة للعمل بموجبها، ويجوز لأي من الطرفين إثبات تاريخه بالشهر العقاري.
        </li>
      </ol>

      <Signatures
        className="mt-6"
        parties={[
          ['الطرف الأول (المؤجر)', c.landlord_name],
          ['الطرف الثاني (المستأجر)', c.tenant_name],
          ['الوسيط (منصة شقة)', 'منصة شقة'],
        ]}
      />

      {furnished && (
        <>
          {/* The annex always starts on its own page in print and PDF. */}
          <div className="html2pdf__page-break" />
          <section className={paper ? '' : 'mt-8 border-t border-dashed border-track pt-6'}>
          <h3 className="text-center text-[16px] font-bold">ملحق رقم (1): قائمة المنقولات والأجهزة</h3>
          <p className="mt-1 text-center text-small text-muted">ملحق لعقد الإيجار المحرر بتاريخ {dateLabel('ar', new Date())} بين الطرفين المذكورين أدناه</p>
          <p className="mt-3">
            يقر الطرفان بأن الشقة {blank(c.unit_desc, 'w-56')} مؤجرة مفروشة بالمنقولات والأجهزة المبينة في الجدول التالي، وبأن القيم الموضحة هي القيم المتفق عليها بين الطرفين{items.some((i) => i.invoice) ? '، والمؤيدة بالفواتير المرفقة' : ''}.
          </p>
          <table className="mt-3 w-full border-collapse text-[13px]">
            <thead>
              <tr className="bg-surface-alt">
                {['م', 'الصنف', 'العدد', 'الحالة', 'قيمة الوحدة', 'الإجمالي (ج.م)', 'فاتورة'].map((h) => (
                  <th key={h} className="border border-line px-2 py-1 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((i, k) => (
                <tr key={i.id}>
                  <td className="border border-line px-2 py-1">{k + 1}</td>
                  <td className="border border-line px-2 py-1">{i.name ? ar(i.name) : '—'}</td>
                  <td className="border border-line px-2 py-1">{i.qty}</td>
                  <td className="border border-line px-2 py-1">{COND_AR[i.condition] ?? i.condition}</td>
                  <td className="border border-line px-2 py-1">{num(i.value)}</td>
                  <td className="border border-line px-2 py-1">{num(i.value * i.qty)}</td>
                  <td className="border border-line px-2 py-1">{i.invoice ? 'مرفقة' : '—'}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="border border-line px-2 py-1" colSpan={5}>
                  إجمالي قيمة المنقولات
                </td>
                <td className="border border-line px-2 py-1" colSpan={2}>
                  {num(total)}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-3">
            يقر الطرف الثاني بأنه استلم المنقولات والأجهزة المبينة أعلاه بحالتها الموضحة قرين كل منها، ويلتزم بالمحافظة عليها وردها بنفس حالتها عند انتهاء العقد مع مراعاة الاستهلاك العادي، وإلا التزم بقيمة ما يتلف أو يفقد منها أو بتكلفة إصلاحه، ويجوز للطرف الأول خصم ذلك من مبلغ التأمين. ويعتبر هذا الملحق جزءاً لا يتجزأ من العقد.
          </p>
          <Signatures
            className="mt-6"
            parties={[
              ['الطرف الأول (المؤجر)', c.landlord_name],
              ['الطرف الثاني (المستأجر)', c.tenant_name],
            ]}
          />
          </section>
        </>
      )}

      {checkin.length > 0 && (
        <>
          <div className="html2pdf__page-break" />
          <section className={paper ? '' : 'mt-8 border-t border-dashed border-track pt-6'}>
            <h3 className="text-center text-[16px] font-bold">ملحق رقم ({furnished ? 2 : 1}): محضر استلام الشقة</h3>
            <p className="mt-1 text-center text-small text-muted">حالة الشقة عند تسليمها للطرف الثاني، بالصور</p>
            <table className="mt-3 w-full border-collapse text-[13px]">
              <thead>
                <tr className="bg-surface-alt">
                  {['م', 'المكان', 'الحالة', 'ملاحظات', 'صور'].map((h) => (
                    <th key={h} className="border border-line px-2 py-1 text-start font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {checkin.map((x, k) => (
                  <tr key={x.id}>
                    <td className="border border-line px-2 py-1 align-top">{k + 1}</td>
                    <td className="border border-line px-2 py-1 align-top">{ar(x.area)}</td>
                    <td className="border border-line px-2 py-1 align-top">{CHECKIN_AR[x.condition] ?? x.condition}</td>
                    <td className="border border-line px-2 py-1 align-top">{x.notes || '—'}</td>
                    <td className="border border-line px-2 py-1 align-top">
                      <div className="flex flex-wrap gap-1">
                        {x.photos.slice(0, 6).map((p) => (
                          <img key={p} src={p} alt="" crossOrigin="anonymous" className="h-12 w-12 rounded object-cover" />
                        ))}
                        {x.photos.length === 0 && '—'}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3">
              يقر الطرفان بأن الشقة سُلمت للطرف الثاني بالحالة الموضحة أعلاه وبالصور المرفقة على منصة شقة، ويلتزم الطرف الثاني بتسليمها عند انتهاء العقد بنفس الحالة مع مراعاة الاستهلاك العادي. ويعتبر هذا المحضر جزءاً لا يتجزأ من العقد.
            </p>
            <Signatures
              className="mt-6"
              parties={[
                ['الطرف الأول (المؤجر)', c.landlord_name],
                ['الطرف الثاني (المستأجر)', c.tenant_name],
              ]}
            />
          </section>
        </>
      )}
    </article>
  );
}
