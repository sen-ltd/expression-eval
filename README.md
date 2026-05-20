# expression-eval

数式を入力すると **トークン列・抽象構文木 (AST)・評価結果** をリアルタイムに表示するブラウザツール。
再帰下降パーサで実装。`^` は右結合、`-2^2 = -4` (WolframAlpha / Python と一致)、関数・変数・定数 (`pi` `e` `tau`) に対応。

![expression-eval screenshot](./assets/screenshot.png)

## 特徴

- **再帰下降パーサ** (Pratt や operator-precedence-climbing ではない、標準的な手書きパーサ)
- **演算子優先順位** を文法で表現 (additive > multiplicative > unary > power > atom)
- **右結合 `^`** — `2^3^2 = 2^9 = 512` (左結合なら 64)
- **unary 優先順位** — `-2^2 = -4` (べき乗が unary minus より先)
- **関数**: `sin` `cos` `sqrt` `log` `min` `max` `hypot` … 20+
- **定数**: `pi` `e` `tau` (大文字も可)
- **変数**: `x = 3` 形式で渡せる
- **エラー位置**: caret つきメッセージで列番号を表示

## 文法 (BNF)

```
expression     := additive
additive       := multiplicative (('+' | '-') multiplicative)*
multiplicative := unary (('*' | '/' | '%') unary)*
unary          := ('-' | '+')? power
power          := atom ('^' unary)?
atom           := number | identifier | identifier '(' args? ')' | '(' expression ')'
args           := expression (',' expression)*
```

優先順位は文法のネストで自然に表現されている。`power` が `unary` を右辺に取ることで `2^-3` のような **負の指数**を許可しつつ `-2^2 = -(2^2) = -4` を正しく扱う。

## 開発

```bash
npm test         # 36 tests
npm run serve    # python3 -m http.server 8080
```

## ライセンス

MIT

---

## 関連リンク

- 💡 **ライブデモ**: TBD
- 📝 **解説記事**: TBD

🛠 *Built by [SEN LLC](https://sen.ltd) as part of an ongoing series of small, focused developer tools.*

<!-- sen-publish:links -->
## Links

- 🌐 Demo: https://sen.ltd/portfolio/expression-eval/
- 📝 記事: https://qiita.com/sen-ltd/items/d46def00fcca5a3daf94
- 📝 dev.to: https://dev.to/sendotltd/a-math-expression-parser-in-250-lines-of-javascript-recursive-descent-right-associative-and-ebb
<!-- /sen-publish:links -->
