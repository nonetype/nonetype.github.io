# 로컬 Chromium 성능 측정

## 검색 페이지의 첫 로드 비용

기준 커밋 `39592bf`와 변경 후 빌드를 같은 공개 글로 비교했습니다. 검색어를 입력하지 않은
`/search/`가 측정 대상입니다. Node.js 24.21.0, Chrome 145.0.7632.6, Lighthouse 13.7.0의
기본 모바일 설정으로 두 빌드의 로컬 미리보기를 번갈아 열었습니다. 아래 값은 캐시가 빈 상태에서
각각 5회 측정한 중앙값입니다.

| 첫 화면 지표 | 변경 전 | 변경 후 |
| --- | ---: | ---: |
| Lighthouse 전송량 | 54,355 B | 7,031 B |
| Lighthouse 요청 수 | 4 | 2 |
| 렌더링을 막는 외부 CSS | 2개 | 1개 |
| 최대 콘텐츠 표시 시간(LCP) | 903 ms | 753 ms |
| 누적 레이아웃 이동(CLS) | 0.016 | 0 |
| 성능 점수 | 100 | 100 |

LCP 범위는 변경 전 902~904 ms, 변경 후 752~754 ms였습니다. 실제 방문자의 속도가 아닌
로컬 모의 측정값입니다. 전송량과 요청 수는 Lighthouse의 `resource-summary` 합계이며
각 5회 모두 같았습니다. 기존 `/favicon.ico`의 404 응답까지 포함하는 `total-byte-weight`는
56,638 B에서 7,031 B로 줄었습니다. 변경 후에는 HTML에 SVG 아이콘을 넣어 이 요청이 없습니다.

검색창은 HTML로 표시합니다. 첫 검색어를 입력해야 Pagefind 엔진과 색인을 받습니다.
기존 위젯의 JS와 CSS는 검색할 때도 받지 않습니다. 대신 검색창과 제어 코드가 들어간 HTML
문서의 전송량은 2,418 B에서 3,767 B로 늘었습니다. Chromium에서 `예제`를 입력해
엔진, 워커, 색인 조각을 받고 원래 글을 열 수 있는지 확인했습니다.

| 빌드 산출물 크기 (압축 전) | 변경 전 | 변경 후 |
| --- | ---: | ---: |
| `/search/`의 초기 실행 JS | 186,455 B | 4,059 B |
| 홈의 초기 실행 JS | 2,429 B | 1,447 B |
| `dist/pagefind/` | 580,757 B | 147,160 B |
| `dist/` 전체 | 661,764 B | 226,926 B |

초기 실행 JS는 HTML에 포함된 스크립트 본문과 처음부터 연결된 JS 파일의 합입니다.
JSON-LD와 검색어 입력 후 가져오는 파일은 제외했습니다. 홈에서는 Markdown 표와 코드 블록에
쓰이는 스크립트를 제외했습니다. `dist/` 크기는 모든 파일의 바이트 합이며 전송량과 다릅니다.

### 다시 측정하기

변경 후 체크아웃에서 기준 커밋의 작업 디렉터리를 한 번 만들고 두 버전을 빌드하세요.

```sh
git worktree add --detach ../nonetype-perf-before 39592bf
(cd ../nonetype-perf-before && npm ci && npm run build)
npm ci && npm run build
```

두 터미널에서 각각 `npm run preview -- --host 127.0.0.1 --port 4321`을 기준 디렉터리에서,
`npm run preview -- --host 127.0.0.1 --port 4322`를 변경 후 디렉터리에서 실행하세요.
다음 명령은 변경 후 디렉터리의 세 번째 터미널에서 실행합니다. `CHROME_BIN`은 로컬 Chrome 실행 파일 경로입니다.
아래 플래그는 측정에 사용한 격리 환경용입니다. 일반 데스크톱에서는 `--no-sandbox`를 빼세요.

```sh
set -e
export CHROME_PATH="${CHROME_BIN:?CHROME_BIN must point to Chrome}"
out=.astro/lighthouse
mkdir -p "$out"
for run in 1 2 3 4 5; do
  for side in before after; do
    port=4321
    if [ "$side" = after ]; then port=4322; fi
    npx --yes lighthouse@13.7.0 "http://127.0.0.1:$port/search/" \
      --quiet --only-categories=performance --chrome-flags='--headless --no-sandbox --disable-dev-shm-usage' \
      --output=json --output-path="$out/search-$side-$run.json"
  done
done
```

[측정 결과 집계 도구](performance-report.mjs)에 각 버전의 `dist`와 보고서 5개를 넘기세요.
`median`은 첫 표의 중앙값이고, 나머지 값은 두 번째 표의 압축 전 바이트 수입니다.

```sh
node docs/performance-report.mjs ../nonetype-perf-before/dist "$out"/search-before-[1-5].json
node docs/performance-report.mjs dist "$out"/search-after-[1-5].json
```

## 홈과 Related posts의 프리페치

**기본값은 끕니다.** 어느 링크에도 접근하지 않은 방문자도 홈에서 요청 1건과 약 1.5 kB를
더 받았습니다. 클릭하지 않은 hover에는 글 HTML 한 건이 더 들었습니다. 속도 이득은
재검증 없이 미리 받은 글을 실제로 열 때만 확인했습니다. 배포한 글의 캐시 정책과
미리 받은 글을 방문하는 비율은 확인하지 못했습니다.

`POST_LINK_PREFETCH=1 npm run build`로 실험을 켭니다. [Astro 프리페치][astro-prefetch]는
사이트 전체에 스크립트를 넣습니다. `prefetchAll`은 사용하지 않습니다. `/`의 글 제목과
글 상세의 Related posts만 `PostList`에 전략을 넘겨 `data-astro-prefetch="hover"`를
출력합니다. 기본 빌드는 스크립트도 속성도 추가하지 않습니다.

### 링크에 접근하지 않았을 때

글 두 편이 있는 동일한 fixture에서 포인터를 움직이거나 Tab을 누르기 전에 측정했습니다.
전송량은 Chromium DevTools Protocol의 `Network.loadingFinished.encodedDataLength`
합계입니다. gzip으로 압축한 실제 HTTP 응답과 헤더를 포함하며 빌드 파일 크기가 아닙니다.
같은 페이지와 캐시 정책에서는 모든 유휴 표본의 요청 수와 바이트가 같았습니다.

| 시작 페이지 | 요청 수 (기준 / 실험) | 기본 미리보기 전송량 (기준 / 실험) | 600초 캐시 전송량 (기준 / 실험) |
| --- | ---: | ---: | ---: |
| `/` | 2 / 3 | 7,310 / 8,839 B | 7,332 / 8,872 B |
| `/posts/welcome/` | 2 / 3 | 8,632 / 10,152 B | 8,654 / 10,185 B |
| `/search/` | 2 / 3 | 8,876 / 10,383 B | 8,898 / 10,416 B |

두 빌드 모두 빈 검색창에서 `/pagefind/` 요청은 0건이었습니다. 기본 미리보기에서 실험
스크립트와 HTML 변화로 유휴 전송량이 홈에서 1,529 B, 글에서 1,520 B 늘었습니다.

### 어떤 글을 미리 받았나

기준 빌드는 hover나 키보드 포커스로 아무것도 받지 않았습니다. 실험 빌드는 두 입력에서
모두 아래 HTML 한 건만 받았습니다. 클릭하지 않고 떠나면 이 전송량을 그대로 씁니다.

| 가리키거나 Tab으로 선택한 링크 | 클릭 전 요청 URL | 기본 미리보기 | 600초 캐시 |
| --- | --- | ---: | ---: |
| 홈에서 첫 글 제목 | `/posts/welcome/` | 4,745 B | 4,756 B |
| 위 글의 Related posts 제목 | `/posts/winter-note/` | 5,297 B | 5,308 B |

실험 빌드에서 홈의 About 링크와 `/tags/Markdown/`, `/categories/Blog/`, `/archive/`의
글 제목은 hover와 Tab 모두 추가 요청이 없었습니다. JavaScript를 끈 Chromium에서도
두 빌드 모두 홈에서 첫 글로, 그 글에서 관련 글로 이동해 해당 제목을 표시했습니다.

### 클릭부터 글 제목이 보이기까지

단위는 ms입니다. 각 칸은 5회 중앙값이며 괄호는 최솟값과 최댓값입니다. 기본 미리보기는
`Cache-Control: no-cache`를 보냅니다. 별도 비교에서는 두 빌드에 똑같이
`public, max-age=600`을 보냈습니다. 후자는 배포 서버에서 측정한 값이 아닙니다.

| 링크 | 입력 | `no-cache` 기준 | `no-cache` 실험 | 600초 기준 | 600초 실험 |
| --- | --- | ---: | ---: | ---: | ---: |
| 홈 | 바로 클릭 | 202 (202~210) | 206 (202~234) | 130 (126~166) | 122 (122~144) |
| 홈 | hover 후 클릭 | 201 (201~205) | 205 (202~205) | 133 (121~150) | 46 (37~70) |
| 홈 | Tab 후 Enter | 205 (197~209) | 201 (197~206) | 134 (117~150) | 54 (45~65) |
| Related posts | 바로 클릭 | 206 (202~218) | 206 (202~218) | 130 (117~150) | 134 (134~142) |
| Related posts | hover 후 클릭 | 205 (201~209) | 206 (201~218) | 129 (126~151) | 54 (41~70) |
| Related posts | Tab 후 Enter | 209 (201~222) | 205 (205~209) | 133 (121~162) | 53 (41~73) |

기본 미리보기는 미리 받은 문서도 클릭하면 서버에 재검증했습니다. hover와 Tab 실험에서
목적지 서버 응답은 매번 `304`였고, 제목 표시 차이는 반복 측정 범위 안에 있었습니다.
600초 캐시에서는 hover와 Tab 뒤 클릭할 때 목적지 서버 요청이 0건이었습니다.
이때만 문서 왕복 한 번을 아껴 두 경로에서 중앙값이 75~87 ms 줄었습니다.
250 ms 동안 글을 다 받은 경우입니다. 짧게 스치거나 터치로 여는 경우의 이득은 측정하지 않았습니다.

‘바로 클릭’에는 의도적인 대기만 없습니다. 실제 클릭도 마우스 진입과 포커스를 일으킵니다.
기본 미리보기에서 바로 클릭한 실험은 같은 목적지에 `200`과 `304` 응답이 한 번씩 있었습니다.
별도 추적에서 첫 요청은 문서 탐색, 두 번째는 프리페치였습니다. 공유 CSS도 재검증했지만
600초 캐시에서는 CSS 요청이 없었습니다. 따라서 프리페치 효과는 같은 캐시 정책 안에서 비교합니다.

### 프리페치 실험 재현

위 표는 `6e89a16`을 기준으로 실험한 결과입니다. Node.js 24.21.0, Astro 7.4.14,
로컬 Chrome 145.0.7632.6을 사용했습니다.
[측정 스크립트](prefetch-benchmark.mjs)는 두 정적 빌드를 번갈아 열며 매 표본마다
캐시가 빈 새 브라우저 컨텍스트를 만듭니다. 같은 표본 안에서는 캐시를 끄거나 지우지
않습니다. 뷰포트는 1280×800, 테마는 밝게, 네트워크 지연은 80 ms,
다운로드는 4 Mbit/s, 업로드는 1 Mbit/s로 고정했습니다.

초기 요청이 500 ms 동안 멎은 뒤 링크에 접근합니다. 바로 클릭하는 경우 외에는
hover 또는 실제 Tab 포커스를 250 ms 유지합니다. 시작은 마우스 클릭 또는 Enter가 만든
`click` 이벤트입니다. 끝은 목적지의 `article h1`에 붙인 Element Timing의
`renderTime`입니다. 각 문서의 `performance.timeOrigin`으로 시계를 맞추고 URL과 제목도
확인합니다. `load` 이벤트나 브라우저 자동화 호출 시간을 제목 표시 시간으로 쓰지 않습니다.

`CHROME_BIN`을 로컬 Chromium 실행 파일로 지정한 뒤 저장소 루트에서 실행하세요.
두 빌드 모두 테스트 글 [welcome.md](../tests/fixtures/welcome.md)와
[winter-note.md](../tests/fixtures/posts/winter-note.md)를 사용합니다.
두 글은 Markdown 태그를 공유하므로 서로를 관련 글로 추천합니다. 원본은 바뀌지 않습니다.
두 빌드에서 바꾸는 값은 `POST_LINK_PREFETCH`뿐입니다. 이후 사이트 변경으로 절댓값은 달라질 수 있습니다.

```bash
set -euo pipefail
: "${CHROME_BIN:?먼저 CHROME_BIN을 내보내세요}"
npm ci
mkdir -p .astro
work=$(mktemp -d "$PWD/.astro/post-links-XXXXXX")
posts=src/content/posts
mkdir "$work/before"
tar --exclude="$posts" -cf - astro.config.mjs src public | tar -xf - -C "$work/before"
cp -R tests/fixtures/posts "$work/before/$posts"
cp tests/fixtures/welcome.md "$work/before/$posts/"
awk 'NR == 2 { print "tags: [Markdown]" } { print }' tests/fixtures/posts/winter-note.md \
  > "$work/before/$posts/winter-note.md"
cp -R "$work/before" "$work/after"

cli="$PWD/node_modules/.bin/astro"
(cd "$work/before" && POST_LINK_PREFETCH=0 "$cli" build)
(cd "$work/after" && POST_LINK_PREFETCH=1 "$cli" build)
node docs/prefetch-benchmark.mjs "$work/before" "$work/after" > "$work/preview.json"
node docs/prefetch-benchmark.mjs "$work/before" "$work/after" cacheable > "$work/cacheable.json"
```

각 JSON의 `medianMs`에는 중앙값이, `samples`에는 표본별 전송량, 클릭 전 URL, 클릭 후
목적지의 HTTP 응답 코드와 제목 표시 시간이 있습니다.

[astro-prefetch]: https://docs.astro.build/ko/guides/prefetch/
