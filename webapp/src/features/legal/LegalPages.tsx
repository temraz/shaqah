// Terms of service and privacy policy, in Arabic and English. Drafts written for Shaqah's actual flows:
// have an Egyptian lawyer review them before launch.
import { useT } from '@/i18n';
import { InfoNote } from '@/components/ui';

type Section = [title: string, paragraphs: string[]];
type Doc = { title: string; updated: string; intro: string; sections: Section[] };

const UPDATED = '2026-12-15';

const TERMS: Record<'ar' | 'en', Doc> = {
  ar: {
    title: 'شروط الاستخدام',
    updated: 'آخر تحديث: 15 ديسمبر 2026',
    intro: 'شقة منصة مصرية لإيجار الشقق السكنية وإدارتها. باستخدامك للمنصة أو بإنشاء حساب، انت بتوافق على الشروط دي.',
    sections: [
      ['1. الحسابات', ['لازم تكون عندك 21 سنة على الأقل وبياناتك صحيحة. الدخول بيكون بكود بيتبعت على إيميلك، وانت مسؤول عن أي استخدام لحسابك.', 'أنواع الحسابات: مالك، مستأجر، مدير عقاري، وإدارة شقة. كل نوع ليه صلاحيات مختلفة.']],
      ['2. إعلانات الشقق', ['المالك بيقر إنه مالك الشقة أو مفوض بتأجيرها، وإن كل البيانات والصور والأسعار في الإعلان صحيحة.', 'منصة شقة بتعيّن مدير عقاري لكل شقة منشورة قبل ما تظهر للمستأجرين، ولها حق وقف أو حذف أي إعلان مخالف أو مضلل.', 'العنوان بالظبط مش بيظهر للمستأجرين غير بعد تأكيد المعاينة.']],
      ['3. المعاينات والتفاوض', ['المستأجر بيطلب معاينة والمدير العقاري بيأكد الميعاد. المدير العقاري بيتفاوض بالنيابة عن المالك في حدود اللي المالك يوافق عليه.']],
      ['4. العقود', ['المنصة بتوفر نموذج عقد إيجار مبني على أحكام القانون المدني المصري والقانون رقم 4 لسنة 1996. النموذج للاستئناس ولا يعتبر استشارة قانونية؛ والأطراف مسؤولين عن مراجعته قبل التوقيع.', 'العقد بيبقى ساري بعد ما المالك يوافق عليه على المنصة ويتوقّع من الطرفين، والمدير العقاري بيرفع النسخة الموقّعة.']],
      ['5. العمولة', ['منصة شقة بتاخد عمولة نسبة من إيجار سنة كاملة من المستأجر، ومن المالك لو النسبة أكبر من صفر، حسب النسب المعلنة على المنصة وقت توقيع العقد.', 'العمولة بتستحق عند الاتفاق وتوقيع العقد، ومش بترجع لو العقد اتلغى بعد كده بسبب أي من الطرفين.']],
      ['6. الإيجار والدفعات', ['منصة شقة بتسجل الدفعات وبتفكّر بمواعيدها، لكنها مش طرف في الدفع ومش بتحتفظ بفلوس الإيجار أو التأمين إلا لو اتفق على غير كده كتابة.', 'المستأجر ممكن يرفع إثبات دفع، والدفعة بتتسجل مدفوعة بعد موافقة المالك.']],
      ['7. الاستخدام المقبول', ['ممنوع نشر بيانات غير صحيحة، أو التحايل لتجنب العمولة بالتعامل المباشر مع مستأجر أو مالك عرفته عن طريق المنصة، أو إساءة استخدام بيانات المستخدمين التانيين.']],
      ['8. المسؤولية', ['منصة شقة بتبذل عناية معقولة في مراجعة الإعلانات والمديرين العقاريين، لكنها مش ضامنة لحالة الشقة أو لالتزام أي طرف بالعقد. مسؤولية شقة في كل الأحوال لا تتعدى قيمة العمولة اللي اتدفعت لها في المعاملة.']],
      ['9. القانون والاختصاص', ['الشروط دي بتخضع لقوانين جمهورية مصر العربية، وتختص المحاكم المصرية بأي نزاع بخصوصها.']],
      ['10. التعديلات والتواصل', ['ممكن نعدل الشروط دي ونبلغك بالتعديلات المهمة على المنصة أو بالإيميل. لأي سؤال: support@shaqah.app']],
    ],
  },
  en: {
    title: 'Terms of service',
    updated: 'Last updated: 15 December 2026',
    intro: 'Shaqah is an Egyptian platform for renting and managing residential apartments. By using it or creating an account you agree to these terms.',
    sections: [
      ['1. Accounts', ['You must be at least 21 and give accurate details. You sign in with a code sent to your email, and you are responsible for any use of your account.', 'Account types: owner, tenant, property manager and Shaqah admin, each with its own permissions.']],
      ['2. Listings', ['Owners confirm they own the apartment or are authorised to rent it, and that the details, photos and prices in the listing are accurate.', 'Shaqah assigns a property manager to every published apartment before tenants can see it, and may pause or remove any misleading listing.', 'The exact address is shared with a tenant only after a visit is confirmed.']],
      ['3. Visits and negotiation', ['Tenants request visits and the property manager confirms them. The property manager negotiates on the owner’s behalf within what the owner agrees to.']],
      ['4. Contracts', ['Shaqah provides a lease template based on the Egyptian Civil Code and Law 4 of 1996. It is a template, not legal advice; the parties are responsible for reviewing it before signing.', 'A lease is active once the owner approves it on Shaqah and both parties sign it; the property manager uploads the signed copy.']],
      ['5. Commission', ['Shaqah charges a commission equal to a percentage of a full year’s rent: from the tenant, and from the owner when that rate is above zero, at the rates shown on Shaqah when the lease is signed.', 'The commission is earned when the lease is agreed and signed, and is not refunded if the lease is cancelled later by either party.']],
      ['6. Rent and payments', ['Shaqah records payments and sends reminders, but is not a party to payments and does not hold rent or deposits unless agreed in writing.', 'A tenant can upload proof of payment; the payment is marked paid once the owner approves it.']],
      ['7. Acceptable use', ['Do not post false information, bypass the commission by dealing directly with a tenant or owner you met through Shaqah, or misuse other users’ data.']],
      ['8. Liability', ['Shaqah takes reasonable care in reviewing listings and property managers but does not guarantee an apartment’s condition or any party’s performance of a lease. Shaqah’s liability is in all cases limited to the commission it received for the transaction.']],
      ['9. Law and jurisdiction', ['These terms are governed by the laws of the Arab Republic of Egypt, and Egyptian courts have jurisdiction over any dispute about them.']],
      ['10. Changes and contact', ['We may update these terms and will tell you about important changes on Shaqah or by email. Questions: support@shaqah.app']],
    ],
  },
};

const PRIVACY: Record<'ar' | 'en', Doc> = {
  ar: {
    title: 'سياسة الخصوصية',
    updated: 'آخر تحديث: 15 ديسمبر 2026',
    intro: 'بنوضح هنا إيه البيانات اللي بنجمعها، وبنستخدمها في إيه، ومين بيشوفها، طبقاً لقانون حماية البيانات الشخصية رقم 151 لسنة 2020.',
    sections: [
      ['1. البيانات اللي بنجمعها', ['بيانات الحساب: الاسم، الإيميل، رقم الموبايل، ونوع الحساب.', 'بيانات الشقق: العنوان والموقع والصور والأسعار اللي المالك بيضيفها.', 'بيانات العقود: الأسماء كما في البطاقة، الرقم القومي، العناوين، الشروط، الفواتير، محضر الاستلام والصور، والعقد الموقّع.', 'بيانات الدفع: مواعيد ومبالغ الدفعات وإثباتات الدفع اللي بترفعها. شقة مش بتحفظ بيانات كروت أو حسابات بنكية.', 'بيانات الاستخدام: سجلات تقنية زي وقت الدخول وعنوان الـ IP لأغراض الأمان.']],
      ['2. بنستخدمها في إيه', ['تشغيل المنصة: عرض الشقق، المعاينات، العقود، تسجيل الدفعات والتذكير بيها.', 'التواصل: إيميلات وإشعارات عن طلباتك وعقودك ودفعاتك؛ وتقدر توقف أنواع منها من الإعدادات لما تتاح.', 'الأمان ومنع الاحتيال، والالتزام بالقانون.']],
      ['3. مين بيشوف بياناتك', ['المستأجر بيشوف بيانات الشقة والمنطقة، والعنوان بالظبط بعد تأكيد المعاينة.', 'المالك بيشوف اسم المستأجر مخفي جزئياً لحد العقد، وبعده بيشوف بيانات العقد كاملة.', 'المدير العقاري المسؤول عن الشقة بيشوف بيانات الطرفين اللازمة لإتمام الإيجار.', 'مزودي خدمات بنعتمد عليهم (استضافة على Amazon Web Services وتخزين الملفات وإرسال الإيميل) بموجب اتفاقيات تحفظ سرية البيانات. ومش بنبيع بياناتك لأي حد.']],
      ['4. التخزين والحماية', ['البيانات محفوظة على خوادم مؤمنة، والملفات في تخزين خاص غير متاح للعامة، والاتصال مشفر. بنحتفظ بنسخ احتياطية يومية.', 'بنحتفظ ببيانات العقود والدفعات طول مدة العقد وللمدة اللي يفرضها القانون بعده، وبعدها بنحذفها أو نخليها غير معرّفة.']],
      ['5. حقوقك', ['تقدر تطلب نسخة من بياناتك أو تصحيحها أو حذف حسابك (مع الاحتفاظ بما يلزم قانوناً للعقود السارية)، بالتواصل على privacy@shaqah.app.']],
      ['6. التعديلات', ['ممكن نحدّث السياسة دي ونبلغك بأي تغيير مهم.']],
    ],
  },
  en: {
    title: 'Privacy policy',
    updated: 'Last updated: 15 December 2026',
    intro: 'This explains what data we collect, why, and who can see it, in line with Egypt’s Personal Data Protection Law No. 151 of 2020.',
    sections: [
      ['1. What we collect', ['Account: name, email, mobile number and account type.', 'Apartments: the address, location, photos and prices owners add.', 'Contracts: full names as on the ID, national ID numbers, addresses, terms, invoices, the move-in report and its photos, and the signed lease.', 'Payments: due dates, amounts and the proofs of payment you upload. Shaqah does not store card or bank account details.', 'Usage: technical logs such as sign-in times and IP addresses, for security.']],
      ['2. Why we use it', ['To run Shaqah: listings, visits, contracts, recording payments and reminders.', 'To contact you about your requests, contracts and payments by email and in-app notifications.', 'For security, fraud prevention and legal obligations.']],
      ['3. Who can see it', ['Tenants see the apartment and its area; the exact address only after a visit is confirmed.', 'Owners see tenants’ names partly hidden until a contract, and the full contract details after that.', 'The property manager on an apartment sees what both parties need to complete the rental.', 'Service providers we rely on (hosting on Amazon Web Services, file storage and email delivery) under confidentiality terms. We never sell your data.']],
      ['4. Storage and security', ['Data is kept on secured servers, files in private storage that is not public, and all connections are encrypted. We keep daily backups.', 'We keep contract and payment records for the length of the lease and as long as the law requires afterwards, then delete or anonymise them.']],
      ['5. Your rights', ['You can ask for a copy of your data, to correct it, or to delete your account (keeping what the law requires for active leases) at privacy@shaqah.app.']],
      ['6. Changes', ['We may update this policy and will tell you about important changes.']],
    ],
  },
};

function LegalDoc({ doc }: { doc: Doc }) {
  const { t } = useT();
  return (
    <article className="mx-auto max-w-[760px] px-4 py-8 md:py-12">
      <h1 className="text-[28px] font-bold text-ink">{doc.title}</h1>
      <p className="mt-1 text-small text-muted">{doc.updated}</p>
      <InfoNote className="mt-4">{t('This text is a draft and will be reviewed by a lawyer before launch.')}</InfoNote>
      <p className="mt-5 text-body leading-relaxed text-ink">{doc.intro}</p>
      {doc.sections.map(([title, paras]) => (
        <section key={title} className="mt-6">
          <h2 className="text-h2">{title}</h2>
          {paras.map((p, i) => (
            <p key={i} className="mt-2 text-body leading-relaxed text-ink">
              {p}
            </p>
          ))}
        </section>
      ))}
      <p className="sr-only">{UPDATED}</p>
    </article>
  );
}

export function TermsPage() {
  const { ar } = useT();
  return <LegalDoc doc={TERMS[ar ? 'ar' : 'en']} />;
}

export function PrivacyPage() {
  const { ar } = useT();
  return <LegalDoc doc={PRIVACY[ar ? 'ar' : 'en']} />;
}
