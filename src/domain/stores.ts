/**
 * よく使われるお店の名前。レシートの店名はロゴ（絵）で印刷されて文字として読めないことが多いため、
 * 読み取った文字の中にこの名前（または読み間違えやすい書き方）があれば、正式な名前で入れる。
 * 名前は勘定科目の候補（suggest.ts）のキーワードと合うように書く。
 */
export const KNOWN_STORES: { name: string; aliases?: string[] }[] = [
  // コンビニ
  { name: 'セブン-イレブン', aliases: ['セブンイレブン', '7-eleven', 'seven-eleven', '7eleven'] },
  { name: 'ファミリーマート', aliases: ['familymart', 'ファミマ'] },
  { name: 'ローソン', aliases: ['lawson'] },
  { name: 'ミニストップ', aliases: ['ministop'] },
  { name: 'デイリーヤマザキ' },
  { name: 'セイコーマート' },
  // ドラッグストア
  { name: 'マツモトキヨシ' },
  { name: 'ウエルシア', aliases: ['welcia'] },
  { name: 'ツルハドラッグ' },
  { name: 'スギ薬局' },
  { name: 'サンドラッグ' },
  { name: 'ココカラファイン' },
  { name: 'ドラッグストアコスモス' },
  // スーパー
  { name: 'イオン', aliases: ['aeon'] },
  { name: 'イトーヨーカドー' },
  { name: '西友', aliases: ['seiyu'] },
  { name: 'まいばすけっと' },
  { name: '成城石井' },
  // 100円ショップ・雑貨・文具
  { name: 'ダイソー', aliases: ['daiso'] },
  { name: 'セリア', aliases: ['seria'] },
  { name: 'キャンドゥ', aliases: ['cando'] },
  { name: 'ロフト', aliases: ['loft'] },
  { name: 'ハンズ', aliases: ['東急ハンズ', 'tokyu hands'] },
  { name: '無印良品', aliases: ['muji'] },
  { name: 'ユニクロ', aliases: ['uniqlo'] },
  // 家電・ホームセンター
  { name: 'ヨドバシカメラ', aliases: ['yodobashi'] },
  { name: 'ビックカメラ', aliases: ['biccamera'] },
  { name: 'ヤマダ電機', aliases: ['ヤマダデンキ'] },
  { name: 'ケーズデンキ' },
  { name: 'エディオン', aliases: ['edion'] },
  { name: 'カインズ', aliases: ['cainz'] },
  { name: 'コーナン' },
  // 書店
  { name: '紀伊國屋書店', aliases: ['紀伊国屋'] },
  { name: 'ジュンク堂書店', aliases: ['ジュンク堂'] },
  { name: '丸善' },
  { name: 'ブックオフ', aliases: ['bookoff'] },
  { name: 'TSUTAYA', aliases: ['ツタヤ'] },
  // カフェ・飲食
  { name: 'スターバックス', aliases: ['starbucks'] },
  { name: 'ドトールコーヒー', aliases: ['ドトール', 'doutor'] },
  { name: 'タリーズコーヒー', aliases: ['タリーズ', "tully's", 'tullys'] },
  { name: 'コメダ珈琲店', aliases: ['コメダ'] },
  { name: 'エクセルシオールカフェ', aliases: ['エクセルシオール'] },
  { name: 'サンマルクカフェ' },
  { name: 'マクドナルド', aliases: ["mcdonald's", 'mcdonalds'] },
  { name: 'モスバーガー' },
  // 交通・ガソリン・配送
  { name: 'ENEOS', aliases: ['エネオス'] },
  { name: '出光', aliases: ['idemitsu', 'apollostation', 'アポロステーション'] },
  { name: 'コスモ石油' },
  { name: '郵便局', aliases: ['日本郵便'] },
  { name: 'ヤマト運輸' },
];
