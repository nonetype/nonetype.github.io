# nonetype 기술 블로그

`src/content/posts/`에 Markdown 파일을 추가하면 Astro가 글 목록과 본문을
정적 HTML로 만듭니다. 글 목록은 발행일이 최근인 글부터 보여 줍니다.

[포스트 작성](#markdown으로-글-쓰기) · [이미지 관리](#이미지-관리하기) ·
[테마 수정](#테마-수정하기) · [로컬 테스트](#로컬-테스트와-미리보기) ·
[GitHub Pages 배포](#github-pages에-배포하기)

## 로컬에서 실행하기

저장소 루트에서 [.nvmrc](.nvmrc)에 지정한 Node.js 버전을 사용하세요.
다음은 nvm을 쓰는 경우입니다. `node -v`가 이미 지정한 버전이면 `npm ci`부터 실행하세요.

```sh
nvm install
npm ci
npm run dev
```

터미널에 표시된 로컬 주소를 여세요. 개발 서버를 실행한 상태에서 글을 편집하면 변경 사항을 볼 수 있습니다.

## Markdown으로 글 쓰기

`src/content/posts/my-note.md`를 만드세요.

```markdown
---
title: "첫 개발 노트"
date: "2026-01-02"
---

오늘 확인한 내용을 적습니다.
```

개발 서버에서 `/posts/my-note/`를 열어 새 글을 확인하세요. `notes/my-note.md`처럼
하위 폴더에 두면 주소는 `/posts/notes/my-note/`입니다. 제목만 바꾸면 주소는 그대로입니다.

-   `title`과 `date`는 필수입니다. 발행일은 `"YYYY-MM-DD"` 형식으로 적으세요.
-   목록에 요약을 표시하려면 `description`을 추가하세요.
-   `draft: true`를 넣으면 개발 서버와 배포 결과 모두에서 글을 숨깁니다.
    공개할 때 해당 줄을 지우세요. 공개 저장소에서는 초안의 원본 파일을 누구나 볼 수 있습니다.
    발행일은 예약 발행에 쓰지 않습니다.

태그, 카테고리, 수정일, 작성자는 모두 선택 사항입니다. 필요한 항목만 닫는 `---` 앞에
넣으세요. 전체 필드와 검증 규칙은 [글 스키마](src/content.config.ts)에서 확인할 수 있습니다.

```yaml
tags: [Astro, Markdown]
categories: [개발 노트]
updated: "2026-01-05"
author: "김하늘"
```

-   `tags`와 `categories`는 문자열 목록입니다. 생략하면 각각 빈 목록(`[]`)이 됩니다.
    항목의 앞뒤 공백을 제거하며 입력 순서를 유지합니다. 빈 문자열이나 한 목록 안의 중복은
    허용하지 않습니다. 대소문자는 구분합니다.
-   `updated`는 마지막 수정일입니다. `date`와 같거나 그 이후여야 합니다.
    두 날짜 모두 `"YYYY-MM-DD"`로 적으세요. 따옴표가 없으면 YAML이
    2월 30일 같은 값을 검증 전에 다른 날짜로 바꿀 수 있습니다.
    글 목록은 수정일이 아닌 발행일로 정렬합니다.
-   `author`는 앞뒤 공백을 제거한 뒤 비어 있지 않은 작성자 이름 하나입니다.
    글의 작성자 메타데이터에 사용하며, 생략하면 `site.author`를 사용합니다.

글 상단에는 발행일과 예상 읽기 시간이 나옵니다. `updated`를 적으면 수정일도 표시합니다.
읽기 시간은 Markdown 본문을 공백으로 나눈 단어 수를 기준으로 합니다.
분당 200단어로 계산해 분 단위로 올림하며, 가장 짧은 글도 1분으로 표시합니다.
글 머리글에서 태그나 카테고리 이름을 누르면 같은 주제의 글을 볼 수 있습니다.

### 본문 서식

글 제목은 이미 `h1`입니다. 본문에서 `## 설치`, `### Linux`처럼 절과 하위 절을 구분하면
스크린 리더에서 제목 단계로 탐색할 수 있고 **목차**에도 같은 구조가 나타납니다. 넓은 화면에서는
절 제목이 세 개 이상인 글을 스크롤해도 본문 왼쪽에 목차가 보입니다.
짧은 목차와 좁은 화면의 목차는 첫 문단 앞에 나옵니다.
자바스크립트를 켜면 목차에서 현재 읽는 절을 굵은 글씨와 배경색으로 표시합니다.
**목차**를 눌러 목록을 접거나 펼치고, 절 제목을 눌러 그 절로 이동하세요.
제목 옆의 `#` 링크 주소를 복사하면 그 절을 공유할 수 있습니다. 제목이 없는 글에는 목차가 나오지 않습니다.

게시글과 작성자 소개에서 GitHub Flavored Markdown(GFM) 표와 작업 목록을 쓸 수 있습니다.
[관측 기록 예시](tests/fixtures/posts/winter-note.md)처럼 `---:`로 숫자 열을
오른쪽에 맞추고, `- [x]`로 완료한 항목을 표시하세요. 좁은 화면에서는 넓은 표나
긴 코드 블록 안에서 좌우로 스크롤할 수 있습니다.

코드 블록의 여는 백틱 세 개 뒤에 `ts`나 `js`처럼 언어를 적으세요.
Astro의 내장 Shiki가 문법을 강조합니다. 블록마다 언어와 줄 번호가 표시됩니다.
언어를 생략하거나 Shiki가 지원하지 않으면 일반 텍스트로 표시합니다.
**코드 복사**를 누르면 언어와 줄 번호를 제외한 코드만 복사됩니다.

### 공개한 글 찾기

홈에는 최신 글 목록과 **About**, 돋보기 검색 링크가 있습니다.
홈과 태그·카테고리별 목록은 제목 오른쪽에 발행일을 표시합니다.
좁은 화면에서는 날짜가 제목 아래에 나옵니다.
공개 글을 구독하려면 페이지 하단의 **RSS**(`/rss.xml`) 링크를 복사해 RSS 리더에 등록하세요.
피드는 초안을 제외하고 최신 글부터 보여 줍니다.

글 하단의 **관련 글**에는 태그나 카테고리가 일치하는 다른 공개 글이 최대 3개 나옵니다.
태그는 태그끼리, 카테고리는 카테고리끼리 비교합니다. 일치 항목이 많은 글부터 보여 주고,
동점이면 발행일이 최근인 글부터 보여 줍니다. 일치하는 글이 없으면 목록을 표시하지 않습니다.

머리글의 **검색**(`/search/`)에서 한글이나 영어로 공개 글의 제목과 본문을 찾을 수 있습니다.
공개 글이 있으면 `npm run build`가 `dist/pagefind/`에 Pagefind 색인을 만듭니다.
검색창은 HTML로 표시하고, 검색 엔진과 색인은 검색어를 입력할 때 불러옵니다.
개발 서버에서는 색인을 만들지 않습니다. 로컬에서 검색하려면 빌드한 뒤 `npm run preview`를 실행하세요.

어느 페이지에서든 하단의 **Archive**(`/archive/`)를 누르면 공개 글을 발행 연도와 월별로 볼 수 있습니다.
각 달에는 최근에 발행한 글부터 나오며, 제목을 누르면 본문으로 이동합니다.

글 머리글의 **Tags**(`/tags/`)와 **Categories**(`/categories/`)를 누르면 전체 이름과 글 수가 나옵니다.
주제별 목록에서도 **All tags** 또는 **All categories**로 전체 목록에 갈 수 있습니다.
예를 들어 `/tags/Markdown/`은 `Markdown` 태그의 글을,
`/categories/Blog/`는 `Blog` 카테고리의 글을 보여 줍니다. 카테고리가 여러 개인 글은
각 카테고리에 나타납니다. 태그별·카테고리별 글 목록은 발행일이 최근인 순서로 정렬하고
`site.pageSize`에 맞춰 페이지를 나눕니다.
`Astro`와 `astro`처럼 대소문자만 다른 이름도 주소가 다르므로 목록의 링크를 사용하세요.

## 이미지 관리하기

한 글에만 쓰는 이미지는 그 글 옆에 두세요. 예를 들어
[snow-depth.svg](tests/fixtures/posts/snow-depth.svg)를 `src/content/posts/my-note.md`와
같은 폴더에 복사한 뒤 글 본문에 다음 줄을 추가하세요.

```markdown
![북쪽 능선과 남쪽 계곡의 적설량 비교](./snow-depth.svg)
```

글과 이미지를 함께 커밋하세요. Astro가 상대 경로를 처리하므로 `public/`에 복사하거나
빌드 결과의 파일명을 본문에 적을 필요가 없습니다. 대괄호 안에는 이미지가 전하는 정보를 적고,
장식용 이미지라면 비워 두세요.

큰 PNG 스크린샷도 `![실행 결과](./image.png)`처럼 넣으세요. Astro가 빌드할 때
여러 폭의 파일과 `srcset`, `sizes`를 생성합니다. 브라우저는 화면 폭과 픽셀 밀도에
따라 파일을 선택합니다. `public/`의 이미지에는 이 변환을 적용하지 않습니다.

여러 글에서 같은 주소로 쓸 이미지는 `public/`에 두세요. 예를 들어
[public/social-card.png](public/social-card.png)는 아래처럼 사이트 루트에서 참조합니다.
주소에 `public/`을 넣지 마세요. 이 폴더의 파일은 초안에서만 사용해도 배포됩니다.

```markdown
![터미널에 표시된 nonetype 이름과 밑줄 커서](/social-card.png)
```

공개 글에 표지가 없으면 빌드할 때 1200×630 PNG 공유 카드를 자동으로 만듭니다. 카드에는 글 제목,
요약, 카테고리·태그, 발행일이 나옵니다. 요약은 `description`을 우선하며, 없으면 Markdown 본문의
첫 일반 문단을 사용합니다. 둘 다 없으면 요약을 생략합니다. 이미지 주소는 완성된 PNG에서 정하므로
글 내용이나 카드 디자인이 달라져 PNG가 바뀌면 새 주소를 씁니다. 초안의 카드는 생성하지 않습니다.

영문은 빌드 환경의 DejaVu Sans와 DejaVu Sans Mono를 쓰고, 없으면 대체 글꼴을 씁니다.
한글용 나눔고딕은 빌드 의존성에 포함되어 있어 따로 설치하지 않아도 됩니다.

자동 카드 대신 직접 고른 표지를 쓰려면 글 옆에 파일을 두세요. 예를 들어 [대시보드 이미지](tests/fixtures/posts/image.png)를
`image.png`로 복사한 뒤 글의 frontmatter에 다음 두 줄을 추가하세요.
`cover`에는 Markdown 파일 기준 상대 경로를 적으세요. 공유 표지에는 PNG, JPEG, WebP, GIF를 쓸 수 있습니다.
SVG는 본문에 쓸 수 있지만 공유 표지로는 쓸 수 없습니다. 표지를 지정하고 `coverAlt`를 생략하거나 공백만 적으면 빌드가 실패합니다.

```yaml
cover: ./image.png
coverAlt: "파란색과 흰색 막대로 적설량을 비교한 대시보드"
```

공유 카드는 본문이나 홈 목록에 표시되지 않습니다. 홈과 About 등 글이 아닌 페이지는
[src/site.ts](src/site.ts)의 `socialImage`를 사용합니다. `socialImage.path`에는
`/social-card.png` 같은 공개 경로나 HTTPS 주소를, `socialImage.alt`에는 이미지 설명을 적으세요.

## 작성자 소개 수정하기

머리글의 **작성자 소개**(`/about/`)를 바꾸려면 [src/content/about.md](src/content/about.md)를 편집하세요.
`title`은 페이지 제목으로, `description`은 메타 설명으로 사용합니다.
소개 문단, 연구 분야와 소셜 링크는 Markdown 본문에 적으세요.
이 페이지는 글 목록이나 글 검색 결과에 나타나지 않습니다.

## 설정과 테마 바꾸기

### 사이트 설정

[src/site.ts](src/site.ts)의 `site` 객체에서 사이트 설정을 바꾸세요.

| 항목 | 쓰임 |
| --- | --- |
| `name` | 사이트 머리글과 페이지 제목에 표시할 이름 |
| `description` | RSS 피드 설명과 페이지의 기본 메타 설명 |
| `homeMetadata` | 홈(`/`)의 브라우저 탭과 공유 카드에 쓸 `title`, 검색과 공유 카드에 쓸 `description` |
| `lang` | HTML 문서의 언어 태그. `ko`는 Open Graph에서 `ko_KR`로 표시합니다. 언어와 지역을 정할 수 없으면 `og:locale`은 생략합니다. |
| `url` | `https://`를 포함한 배포 주소. Astro가 각 페이지의 대표 URL(`canonical`)을 만들 때 사용합니다. |
| `author` | 페이지 메타데이터에 쓸 기본 작성자 이름 |
| `socialImage` | [공유 카드 이미지의 주소와 대체 텍스트](#이미지-관리하기) |
| `socialLinks` | 홈과 그 다음 목록 페이지를 제외한 페이지 하단에 표시할 링크 배열. 항목마다 `label`에 표시 이름, `href`에 프로필 URL을 적으세요. 빈 배열이면 표시하지 않습니다. |
| `pageSize` | 목록 한 페이지에 표시할 글 수. 양의 정수를 사용하세요. |

Open Graph와 Twitter Card는 페이지 제목과 설명을 사용합니다. 두 카드와 JSON-LD의
`image`는 같은 [공유 이미지](#이미지-관리하기)를 가리킵니다.
`og:url`과 JSON-LD의 `url`은 해당 페이지의 canonical URL과 같습니다.
JSON-LD는 홈을 `WebSite`, 글을 `BlogPosting`, 나머지 페이지를 `WebPage`로 표시합니다.
글에는 작성자와 발행일이 포함되며, `updated`를 적은 글에만 수정일이 나옵니다.

`npm run build`는 공개 페이지의 사이트맵과 `/sitemap-index.xml` 색인을 만듭니다.
각 페이지의 `<head>`와 `/robots.txt`는 이 색인의 절대 URL을 안내합니다.
`/robots.txt`는 모든 크롤러의 접근을 허용합니다.
사이트맵은 `updated`를 적은 공개 글에만 그 날짜를 `lastmod`로 기록합니다.

첫 목록 페이지는 `/`, 두 번째 페이지는 `/2/`입니다. 페이지 분할은 Astro의
[`paginate()`][paginate]가 담당합니다.

### 테마 수정하기

[theme.css](src/styles/theme.css)는 공통 스타일을 적용할 순서대로 불러옵니다.
바꾸려는 대상에 맞는 파일을 수정하세요.

-   색상, 글꼴, 여백, 테두리, 너비의 공통값은 [tokens.css](src/styles/tokens.css)의 `:root`에서 바꾸세요.
-   페이지 너비와 넓은 화면의 목차 배치는 [layout.css](src/styles/layout.css)에서 조정하세요.
-   본문 기본 서체와 제목, 링크, 날짜의 글자 스타일은 [typography.css](src/styles/typography.css)에서 바꾸세요.
    글과 작성자 소개 안의 표, 이미지, 인용문은 [prose.css](src/styles/prose.css)의 `.prose` 규칙을 수정하세요.
-   [탐색 메뉴](src/styles/components/navigation.css), [테마 선택기](src/styles/components/theme-picker.css),
    [글 목록과 글 머리글](src/styles/components/posts.css), [코드 블록](src/styles/components/code-block.css)은 각 파일에서 수정하세요.
    코드 블록은 Markdown의 기본 `pre` 여백을 덮어쓰므로 `prose.css` 다음에 불러옵니다.
-   사이트 이름 옆 커서의 모양과 깜박임은 [effects.css](src/styles/effects.css)에서 바꾸세요.
    [별자리 효과](src/styles/constellation.css)는 공통 스타일에 포함하지 않고 별자리를 그릴 때만 적용합니다.

사이트의 링크 색을 바꾸려면 `--accent`의 `light-dark()` 값을 수정하세요.
첫 번째 색은 라이트 테마에, 두 번째 색은 다크 테마에 적용됩니다.
개발 서버에서 글을 열고 상단 검색 옆의 테마 아이콘을 누르세요. 모니터는 **System**,
해는 **Light**, 초승달은 **Dark**를 나타냅니다. 메뉴에서 **Light**와 **Dark**를
차례로 골라 두 배경에서 링크가 잘 보이는지 확인하세요.

![검색 옆의 테마 아이콘과 현재 선택에 체크 표시가 있는 메뉴](docs/theme-picker.png)

처음 방문하면 블로그는 기기의 테마를 따릅니다. 어느 페이지에서든 **Light**나 **Dark**를 고르면
다른 페이지로 이동하거나 다시 방문해도 선택이 유지됩니다. 기기의 테마를 다시 따르려면
**System**을 고르세요. 브라우저가 저장을 차단하면 수동 선택은 현재 페이지에만 적용됩니다.
`light-dark()`를 지원하지 않는 브라우저에서는 선택한 테마에 맞는 브라우저 기본 색상을 사용합니다.

다크모드에서 좌우 여백이 충분하면 본문 바깥에 별자리가 하나씩 나타납니다.
가장 밝은 별 하나가 먼저 선명하게 반짝이고, 약 1.2초 뒤 나머지 별들이 함께 약하게 반짝입니다.
연결선이 완성된 뒤에도 밝은 별에는 가는 빛살이 남습니다. 별빛은 중심에서 멀어질수록
옅어지고, 별마다 다른 속도로 조금씩 어두워졌다 밝아집니다.
연결선은 그대로 유지됩니다. 기기의 **동작 줄이기** 설정을 켜면 표시하지 않습니다.

새 별자리는 [별자리 목록](src/lib/constellations.ts)에 추가하세요. `stars`의 각 항목에는
같은 축척의 0~100 좌표 `(x, y)`, 겉보기등급, 연결할 앞선 별의 인덱스를 넣습니다.
인덱스는 0부터 시작합니다. 마지막에 Johnson B−V 색지수를 넣으면 별빛 가장자리에
색조를 반영합니다. 생략하면 중성색을 씁니다. 겉보기등급이 가장 작은 별이 먼저 빛나며,
등급이 같으면 앞선 별을 고릅니다.

`--font-size-body`는 본문 글자 크기를, `--space-lg`는 페이지 좌우 여백을 정합니다.
`--space-sm`으로 상단 메뉴 항목 사이의 간격을 조정하세요.
`--touch-target-size`는 메뉴 링크와 테마 선택기의 최소 터치 영역을 정합니다.
`--border-width`는 구분선과 표 테두리의 두께를, `--content-width`는 본문 최대 너비를 정합니다.
본문의 줄 길이는 `--post-measure`로 제한합니다. 넓은 화면에서 목차의 너비는
`--post-outline-width`로 조정하세요.

### 공통 레이아웃

홈은 [Hallmark의 Index-First](https://github.com/Nutlope/hallmark/blob/main/skills/hallmark/references/macrostructures/13-index-first.md)를 참고해
소개 배너나 사이드바 없이 글 목록부터 보여 줍니다.

-   [Layout.astro](src/layouts/Layout.astro)에서 모든 페이지의 본문 배치를 관리합니다.
    [PageMetadata.astro](src/components/PageMetadata.astro)가 대표 URL, 공유 카드와 JSON-LD를 출력합니다.
    [Header.astro](src/components/Header.astro)에 사이트 이름과 About, 검색 링크, 테마 선택기가 있습니다.
    [Footer.astro](src/components/Footer.astro)는 모든 페이지에 **Archive**와 **RSS** 링크를 표시합니다.
    홈과 그 다음 글 목록 페이지에는 이 두 링크만 표시합니다. 다른 페이지에는
    `socialLinks`에 설정한 링크도 표시합니다.
-   글 목록을 표시하려면 [PostList.astro](src/components/PostList.astro)에 글 배열을 `posts`로 넘기세요.
    날짜와 제목만 표시하려면 아카이브처럼 `compact`를 함께 넘기세요.
    이전·다음 페이지 링크가 필요하면 [Pagination.astro](src/components/Pagination.astro)에
    `paginate()`가 만든 `page`를 넘기세요.
    글 머리글의 읽기 시간과 태그·카테고리 링크는
    [포스트 페이지](src/pages/posts/%5B...id%5D.astro)에서 표시합니다.
-   주소별 페이지 구성과 Markdown 본문 렌더링은 [src/pages/](src/pages/)에 있습니다.
    글의 공개 조건이나 정렬 순서를 바꾸려면 [src/lib/posts.ts](src/lib/posts.ts)를 수정하세요.

테마 패키지나 LLM API 키는 필요하지 않습니다.

[paginate]: https://docs.astro.build/en/reference/routing-reference/#paginate

## 로컬 테스트와 미리보기

### PR 변경 사항 검증하기

게시할 변경 사항은 로컬에서 검증하세요. PR을 올릴 때는 최신 커밋에서 실행하세요.

```sh
npm ci
npm run verify
```

`npm run verify`는 다음 명령을 순서대로 실행합니다.

1.  `npm run check`로 Astro와 TypeScript 오류를 검사합니다.
2.  `npm test`로 임시 사이트를 빌드해 글과 이미지, 초안 제외, 검색 색인, 메타데이터,
    링크를 검사합니다. 잘못된 frontmatter에서 빌드가 실패하는지도 확인합니다.
    이 테스트는 실제 글을 수정하지 않습니다.
3.  `npm run build`로 저장소의 글을 빌드해 배포할 `dist/`를 만듭니다.

[PR 템플릿](.github/pull_request_template.md)에 결과와 `git rev-parse HEAD`로 확인한
커밋 SHA를 남기세요. 새 커밋을 추가하면 다시 검증하세요. PR용 원격 CI는 없습니다.

### 브라우저 검사

브라우저 검사까지 실행하려면 `CHROME_BIN`에 설치된 Chrome 또는 Chromium 실행 파일을
지정하세요. 아래 경로는 예시입니다. 지정하지 않으면 `npm test`는 브라우저 검사만 건너뜁니다.

```sh
CHROME_BIN=/usr/bin/chromium npm test
```

모바일, 태블릿, 데스크톱 너비에서 빌드한 각 페이지가 가로 스크롤 없이 표시되는지 검사합니다.
검색 결과의 긴 제목, 모바일 메뉴의 터치 영역, 글 본문과 목차 배치도 확인합니다.
브라우저 검사는 시스템 테마와 수동 선택, 제목과 날짜 배치, 이미지 비율, 디자인 토큰,
표의 줄바꿈과 열 정렬, 코드 블록 안의 가로 스크롤과 클립보드 복사도 다룹니다.
Markdown 스크린샷 검사는 같은 픽셀 밀도와 빈 캐시에서 모바일과 데스크톱이 각각
선택한 파일과 전송 바이트 수를 출력합니다.

같은 명령으로 [접근성 검사](tests/accessibility.mjs)를 실행합니다. axe-core가 글 목록, 본문,
검색 결과, 404 등에서 두 테마의 WCAG A·AA 자동 검사 항목을 확인합니다. 키보드로 본문과
목차의 목적지에 포커스가 가는지, 넓은 표를 방향키로 스크롤할 수 있는지 확인합니다.
화면에 다 들어오는 표를 Tab으로 건너뛰고 검색 결과를 열 수 있는지도 검사합니다.
일반 크기 텍스트의 최소 대비 기준은 4.5:1이고 검색창과 코드 복사 버튼 테두리는 3:1입니다.

브라우저 검사는 스크린 리더의 음성 출력을 재생하지 않습니다. 수동으로 확인할 때는 글에서
제목 목록과 링크 목록을 각각 여세요. 절 제목과 해당 고유 링크가 별도 항목으로 나와야 합니다.
검색창에 검색어를 입력하면 입력 위치는 그대로 있고 결과 수가 안내되어야 합니다.

### 배포 결과 미리 보기

`npm run verify` 또는 `npm run build`가 끝난 뒤 다음 명령을 실행하세요.

```sh
npm run preview
```

터미널에 표시된 주소에서 새 글과 이미지를 열어 보세요. 미리보기는 `dist/`를 사용하므로
원본을 고쳤다면 다시 빌드하세요. `/search/`에서 새 글이 검색되는지도 확인할 수 있습니다.
성능을 비교할 때는 [검색과 글 탐색의 성능 측정](docs/performance.md)을 참고하세요.

미리보기에서 `/posts/notes/missing-post/`처럼 존재하지 않는 글 주소를 열면 사이트 메뉴와
홈 링크가 있는 `dist/404.html`이 표시됩니다. 글 주소 끝의 `/`를 생략하면 Astro 미리보기가
기본 404 화면을 표시합니다.

## GitHub Pages에 배포하기

처음 배포한다면 [전환 설정](#github-pages로-전환하기)을 먼저 마치세요.
이후에는 다음 순서로 게시하세요.

1.  [로컬 검증](#pr-변경-사항-검증하기)을 통과한 변경을 저장소의 기본 브랜치에 반영하세요.
    `dist/`를 커밋할 필요는 없습니다.
2.  기본 브랜치에 푸시되면 [Astro Pages 워크플로](.github/workflows/astro-pages.yml)의
    `build` 작업이 `npm ci`와 `npm run verify`를 실행합니다. 검증을 통과해야 `dist/`를
    업로드하고 `deploy` 작업이 GitHub Pages에 게시합니다.
3.  **Actions > Astro Pages**에서 해당 커밋의 `deploy` 성공을 확인하세요.
    `github-pages` 환경에 표시된 주소를 열어 새 글과 이미지가 보이는지 확인하세요.

`ASTRO_PAGES_BRANCH`가 비어 있으면 빌드와 배포를 모두 건너뜁니다. 값을 설정했다면
기본 브랜치 이름과 대소문자까지 일치해야 게시합니다. 다른 브랜치나 태그에 푸시하거나
브랜치를 삭제해도 게시하지 않습니다.

### GitHub Pages로 전환하기

이 블로그는 Astro에서 새로 작성하는 글만 발행합니다. 첫 게시를 준비하는 동안에는
`ASTRO_PAGES_BRANCH`를 비워 두고, 아래 설정과 로컬 검증을 마친 뒤에 지정하세요.

1.  배포할 소스를 로컬에서 `npm run verify`로 검증하세요.
2.  [src/site.ts](src/site.ts)의 `url`을 배포 주소에 맞추세요.
    GitHub 기본 주소는 `https://nonetype.github.io`, 기존 맞춤 도메인은 `https://nonetype.kr`입니다.
    두 주소 모두 사용자 사이트이므로 저장소 이름을 `base`에 붙이지 않습니다.
3.  **Settings > Pages > Source**에서 **GitHub Actions**를 선택하고, 같은 Pages 사이트에
    다른 워크플로가 중복으로 게시하지 않는지 확인하세요. **Custom domain**을 앞에서 고른 주소에 맞추세요.
    `github.io` 주소만 사용하려면 기존 맞춤 도메인을 해제하세요.
4.  새 소스가 저장소의 기본 브랜치에 있는지 확인하세요.
    **Settings > Environments > github-pages**에서 기본 브랜치만 배포하도록 허용하세요.
5.  **Settings > Secrets and variables > Actions > Variables**에
    `ASTRO_PAGES_BRANCH`를 만들고 기본 브랜치 이름을 대소문자까지 일치하게 넣으세요.
