/** 店名・内容から勘定科目の候補を出す。学習ルール → 内蔵キーワードの順に見る。 */

const BUILTIN: { account: string; keywords: string[] }[] = [
  { account: 'ryohi', keywords: ['jr', '駅', '鉄道', 'メトロ', '地下鉄', 'バス', 'タクシー', 'suica', 'pasmo', 'eneos', '出光', 'コスモ石油', 'シェル', 'ガソリン', '駐車', 'パーキング', '高速', 'etc', '新幹線'] },
  { account: 'tsushin', keywords: ['docomo', 'ドコモ', 'au', 'softbank', 'ソフトバンク', '楽天モバイル', 'ahamo', 'povo', 'ymobile', 'ワイモバイル', '光回線', 'プロバイダ', '切手', '郵便'] },
  { account: 'kaigi', keywords: ['スターバックス', 'スタバ', 'ドトール', 'タリーズ', 'コメダ', 'カフェ', '喫茶', 'cafe', 'coffee'] },
  { account: 'settai', keywords: ['居酒屋', '酒場', 'ダイニング', '焼肉', '寿司', 'レストラン', 'バー', '手土産', 'お土産', '贈答'] },
  { account: 'shomohin', keywords: ['amazon', 'アマゾン', 'ダイソー', 'セリア', 'ロフト', '無印', 'ヨドバシ', 'ビックカメラ', 'ヤマダ電機', 'ホームセンター', 'カインズ', '文具', '文房具'] },
  { account: 'shosho', keywords: ['書店', '本屋', 'ブックオフ', '紀伊國屋', 'ジュンク堂', 'kindle', '新聞'] },
  { account: 'nizukuri', keywords: ['ヤマト運輸', '佐川', 'ゆうパック', '宅急便', '送料'] },
  { account: 'kokoku', keywords: ['名刺', 'チラシ', '広告', 'ラクスル'] },
  { account: 'kenshu', keywords: ['セミナー', '研修', '講座'] },
  { account: 'tesuryo', keywords: ['手数料'] },
  { account: 'sozei', keywords: ['印紙'] },
];

/** 学習ルールのキー（全角半角・大文字小文字・空白をならす） */
export function vendorKey(vendor: string): string {
  return vendor
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(株式会社|\(株\)|有限会社|\(有\))/g, '');
}

export function suggestAccount(text: string, learned: Record<string, string> = {}): string | null {
  const key = vendorKey(text);
  if (!key) return null;
  if (learned[key]) return learned[key];
  for (const [k, account] of Object.entries(learned)) {
    if (k.length >= 2 && key.includes(k)) return account;
  }
  for (const rule of BUILTIN) {
    for (const kw of rule.keywords) {
      const k = vendorKey(kw);
      // 2文字以下の英字キーワード（au など）は単語として一致したときだけ
      if (/^[a-z]{1,2}$/.test(k)) {
        if (new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(key)) return rule.account;
      } else if (key.includes(k)) {
        return rule.account;
      }
    }
  }
  return null;
}
