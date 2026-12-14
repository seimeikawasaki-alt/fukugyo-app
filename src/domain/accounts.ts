export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface Account {
  id: string;
  name: string; // 決算書上の正式名
  type: AccountType;
  label?: string; // 画面に出す日常の言葉
  examples?: string; // 具体例
}

/** 経費科目（青色申告決算書の並び順）。label/examples は入力画面用 */
export const EXPENSE_ACCOUNTS: Account[] = [
  { id: 'sozei', name: '租税公課', type: 'expense', label: '税金・印紙', examples: '収入印紙・事業用の税金' },
  { id: 'nizukuri', name: '荷造運賃', type: 'expense', label: '送料', examples: '宅配便・郵送料' },
  { id: 'suido', name: '水道光熱費', type: 'expense', label: '電気・ガス・水道', examples: '事業で使った分' },
  { id: 'ryohi', name: '旅費交通費', type: 'expense', label: '交通費', examples: '電車・バス・タクシー・ガソリン・駐車場' },
  { id: 'tsushin', name: '通信費', type: 'expense', label: '通信費', examples: 'スマホ代・ネット代・切手' },
  { id: 'kokoku', name: '広告宣伝費', type: 'expense', label: '広告・宣伝', examples: '名刺・チラシ・広告' },
  { id: 'settai', name: '接待交際費', type: 'expense', label: '接待・手土産', examples: '取引先との飲食・贈答品' },
  { id: 'hoken', name: '損害保険料', type: 'expense', label: '保険', examples: '事業用の損害保険' },
  { id: 'shuzen', name: '修繕費', type: 'expense', label: '修理', examples: '事業で使う物の修理' },
  { id: 'shomohin', name: '消耗品費', type: 'expense', label: '消耗品・備品', examples: '文房具・10万円未満の道具' },
  { id: 'fukuri', name: '福利厚生費', type: 'expense', label: '福利厚生', examples: '従業員のための費用' },
  { id: 'gaichu', name: '外注工賃', type: 'expense', label: '外注', examples: '仕事を人に頼んだ費用' },
  { id: 'chidai', name: '地代家賃', type: 'expense', label: '家賃', examples: '事務所・自宅の事業分' },
  { id: 'kaigi', name: '会議費', type: 'expense', label: '打ち合わせ', examples: 'カフェでの打ち合わせ' },
  { id: 'shosho', name: '新聞図書費', type: 'expense', label: '本・資料', examples: '書籍・新聞・有料記事' },
  { id: 'tesuryo', name: '支払手数料', type: 'expense', label: '手数料', examples: '振込手数料・サービス手数料' },
  { id: 'kenshu', name: '研修費', type: 'expense', label: '勉強・セミナー', examples: 'セミナー参加費' },
  { id: 'zappi', name: '雑費', type: 'expense', label: 'その他', examples: 'どれにも当てはまらないもの' },
];

export const SYSTEM_ACCOUNTS: Account[] = [
  { id: 'urikake', name: '売掛金', type: 'asset', label: '請求したがまだ入金されていない分' },
  { id: 'nushikashi', name: '事業主貸', type: 'asset', label: '副業のお金が自分の口座に入った分（源泉徴収された税金を含む）' },
  { id: 'nushikari', name: '事業主借', type: 'liability', label: '経費を自分のお金で払った分' },
  { id: 'motoire', name: '元入金', type: 'equity', label: '年の初めの元手' },
  { id: 'uriage', name: '売上高', type: 'revenue', label: '売上' },
];

export const ALL_ACCOUNTS: Account[] = [...SYSTEM_ACCOUNTS, ...EXPENSE_ACCOUNTS];

const byId = new Map(ALL_ACCOUNTS.map((a) => [a.id, a]));

export function getAccount(id: string): Account {
  const a = byId.get(id);
  if (!a) throw new Error(`unknown account: ${id}`);
  return a;
}

export function isExpenseAccount(id: string): boolean {
  return byId.get(id)?.type === 'expense';
}
