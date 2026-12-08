# 검색 페이지의 첫 로드 비용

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

## 다시 측정하기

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
