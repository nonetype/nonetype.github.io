# nonetype 기술 블로그

`src/content/posts/`에 Markdown 파일을 추가하면 Astro가 글 목록과 본문을
정적 HTML로 만듭니다. 글 목록은 발행일이 최근인 글부터 보여 줍니다.
홈과 태그·카테고리별 목록은 제목 오른쪽에 발행일을 표시합니다.
좁은 화면에서는 날짜가 제목 아래에 나옵니다.

공개 글을 구독하려면 사이트 주소 끝에 `/rss.xml`을 붙여 RSS 리더에 등록하세요.
피드에는 최근에 발행한 글부터 나오며 초안은 포함하지 않습니다.

## 로컬에서 실행하기

[.nvmrc](.nvmrc)에 지정한 Node.js 버전을 사용하세요. nvm을 사용한다면 다음 명령을 실행하세요.

```sh
nvm install
npm ci
npm run dev
```

터미널에 표시된 로컬 주소를 여세요. 개발 서버를 실행한 상태에서 글을 편집하면 변경 사항을 볼 수 있습니다.

## Markdown으로 글 쓰기

[src/content/posts/welcome.md](src/content/posts/welcome.md)를 복사하거나
`src/content/posts/my-note.md`를 만드세요.

```markdown
---
title: "첫 개발 노트"
date: "2026-01-02"
---

오늘 확인한 내용을 적습니다.
```

-   `title`과 `date`는 필수입니다. 발행일은 `"YYYY-MM-DD"` 형식으로 적으세요.
-   목록에 요약을 표시하려면 `description`을 추가하세요.
-   `draft: true`를 넣으면 개발 서버와 배포 결과 모두에서 글을 숨깁니다.
    공개할 때 해당 줄을 지우세요. 공개 저장소에서는 초안의 원본 파일을 누구나 볼 수 있습니다.
    발행일은 예약 발행에 쓰지 않습니다.

태그, 카테고리, 수정일, 작성자는 모두 선택 사항입니다. 기존 글은 고치지 않아도 됩니다.
필요한 항목만 닫는 `---` 앞에 넣으세요.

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
    이 글의 `<meta name="author">`에 사용하며, 생략하면 `site.author`를 사용합니다.

글 상단에는 발행일과 예상 읽기 시간이 나옵니다. `updated`를 적으면 수정일도 표시합니다.
읽기 시간은 Markdown 본문을 공백으로 나눈 단어 수를 기준으로 합니다.
분당 200단어로 계산해 분 단위로 올림하며, 가장 짧은 글도 1분으로 표시합니다.
태그나 카테고리를 누르면 같은 태그나 카테고리의 글을 볼 수 있습니다.

위 글의 주소는 `/posts/my-note/`입니다. 하위 폴더도 주소에 포함됩니다.
제목을 바꿔도 파일 경로를 유지하면 주소는 그대로입니다. 예시 글은 삭제해도 됩니다.

Markdown 파일과 같은 폴더의 이미지는 `./파일명`으로 참조할 수 있습니다.
예를 들어 `src/content/posts/notes/`에 `winter-note.md`와
[snow-depth.svg](tests/fixtures/posts/snow-depth.svg)를 함께 두고 `winter-note.md`에 다음을 적으세요.

```markdown
![북쪽 능선과 남쪽 계곡의 적설량 비교](./snow-depth.svg)
```

Astro가 빌드에 이미지를 포함하므로 `public/`에 따로 복사할 필요가 없습니다.
대괄호 안에는 이미지가 전하는 정보를 적고, 장식용 이미지라면 비워 두세요.

글 제목은 이미 `h1`입니다. 본문에서 `## 설치`, `### Linux`처럼 절과 하위 절을 구분하면
스크린 리더에서 제목 단계로 탐색할 수 있고 **목차**에도 같은 구조가 나타납니다. 넓은 화면에서는
글을 스크롤해도 본문 왼쪽에 목차가 보입니다. 좁은 화면에서는 첫 문단 앞에 나옵니다.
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

글 하단의 **관련 글**에는 태그나 카테고리가 일치하는 다른 공개 글이 최대 3개 나옵니다.
태그는 태그끼리, 카테고리는 카테고리끼리 비교합니다. 일치 항목이 많은 글부터 보여 주고,
동점이면 발행일이 최근인 글부터 보여 줍니다. 일치하는 글이 없으면 목록을 표시하지 않습니다.

머리글의 **검색**(`/search/`)에서 한글이나 영어로 공개 글의 제목과 본문을 찾을 수 있습니다.
공개 글이 있으면 `npm run build`가 `dist/pagefind/`에 Pagefind 색인을 만듭니다.
검색창은 HTML로 표시하고, 검색 엔진과 색인은 검색어를 입력할 때 불러옵니다.
개발 서버에서는 색인을 만들지 않습니다. 로컬에서 검색하려면 빌드한 뒤 `npm run preview`를 실행하세요.

머리글의 **아카이브**(`/archive/`)에서 모든 공개 글을 발행 연도와 월별로 볼 수 있습니다.
각 달에는 최근에 발행한 글부터 나오며, 제목을 누르면 본문으로 이동합니다.

머리글의 **태그 목록**(`/tags/`)과 **카테고리 목록**(`/categories/`)에는 공개 글에 쓰인
이름과 글 수가 나옵니다. 예를 들어 `/tags/Markdown/`은 `Markdown` 태그의 글을,
`/categories/블로그/`는 `블로그` 카테고리의 글을 보여 줍니다. 카테고리가 여러 개인 글은
각 카테고리에 나타납니다. 태그별·카테고리별 글 목록은 발행일이 최근인 순서로 정렬하고
`site.pageSize`에 맞춰 페이지를 나눕니다.
`Astro`와 `astro`처럼 대소문자만 다른 이름도 주소가 다르므로 목록의 링크를 사용하세요.

## 작성자 소개 수정하기

머리글의 **작성자 소개**(`/about/`)를 바꾸려면 [src/content/about.md](src/content/about.md)를 편집하세요.
`title`은 페이지 제목으로, `description`은 메타 설명으로 사용합니다.
소개 문단, 연구 분야와 소셜 링크는 Markdown 본문에 적으세요.
이 페이지는 글 목록이나 글 검색 결과에 나타나지 않습니다.

## 설정과 테마 바꾸기

[src/site.ts](src/site.ts)의 `site` 객체에서 사이트 설정을 바꾸세요.

| 항목 | 쓰임 |
| --- | --- |
| `name` | 사이트 머리글과 페이지 제목에 표시할 이름 |
| `description` | 글 목록에 표시할 소개. 설명이 없는 글의 기본 메타 설명으로도 사용합니다. |
| `lang` | HTML 문서의 언어 태그. `ko`는 Open Graph에서 `ko_KR`로 표시합니다. 언어와 지역을 정할 수 없으면 `og:locale`은 생략합니다. |
| `url` | `https://`를 포함한 배포 주소. Astro가 각 페이지의 대표 URL(`canonical`)을 만들 때 사용합니다. |
| `author` | 사이드바에 표시할 작성자 이름. 페이지 메타데이터의 기본 작성자 이름으로도 사용합니다. |
| `socialImage` | 공유 카드 이미지. `path`에는 `public/`에 둔 파일의 경로(예: `/social-card.png`)나 HTTPS 이미지 URL을, `alt`에는 이미지 설명을 적으세요. |
| `socialLinks` | 페이지 하단에 표시할 링크 배열. 항목마다 `label`에 표시 이름, `href`에 프로필 URL을 적으세요. 빈 배열이면 표시하지 않습니다. |
| `pageSize` | 목록 한 페이지에 표시할 글 수. 양의 정수를 사용하세요. |

Open Graph와 Twitter Card는 페이지 제목과 설명, [기본 공유 이미지](public/social-card.png)를 사용합니다.
`og:url`과 JSON-LD의 `url`은 해당 페이지의 canonical URL과 같습니다.
JSON-LD는 홈을 `WebSite`, 글을 `BlogPosting`, 나머지 페이지를 `WebPage`로 표시합니다.
글에는 작성자와 발행일이 포함되며, `updated`를 적은 글에만 수정일이 나옵니다.

`npm run build`는 공개 페이지의 사이트맵과 `/sitemap-index.xml` 색인을 만듭니다.
`/robots.txt`는 모든 크롤러의 접근을 허용하고 이 색인의 절대 URL을 알려 줍니다.

첫 목록 페이지는 `/`, 두 번째 페이지는 `/2/`입니다. 페이지 분할은 Astro의
[`paginate()`][paginate]가 담당합니다.

처음 방문하면 블로그는 기기의 테마를 따릅니다. 머리글의 **화면 테마**에서 **라이트**나
**다크**를 고르면 이 브라우저에 선택이 저장됩니다. 기기의 테마 변경을 다시 따르려면
**시스템**을 고르세요. 브라우저가 저장을 차단하면 수동 선택은 현재 페이지에만 적용됩니다.
`light-dark()`를 지원하지 않는 브라우저에서는 선택한 테마에 맞는 브라우저 기본 색상을 사용합니다.

공통 테마를 바꾸려면 [src/styles/theme.css](src/styles/theme.css)의 `:root`에서
디자인 토큰을 수정하세요. `--accent`는 링크 색을, `--font-size-body`는 본문 글자 크기를
정합니다. `--space-lg`를 바꾸면 페이지 좌우 여백과 메뉴 간격이 함께 바뀝니다.
작은 화면이나 터치 기기에서는 `--touch-target-size`로 메뉴 링크와 테마 선택기의 최소 높이를 정합니다.
`--border-width`는 구분선과 표 테두리의 두께를, `--content-width`는 본문 최대 너비를 정합니다.
포스트의 줄 길이는 `--post-measure`로 제한합니다. 넓은 화면에서 목차의 너비는
`--post-outline-width`로, 작성자 사이드바의 너비는 `--sidebar-width`로 조정하세요.

-   [Layout.astro](src/layouts/Layout.astro)에서 모든 페이지의 본문 배치를 관리합니다.
    [PageMetadata.astro](src/components/PageMetadata.astro)가 대표 URL, 공유 카드와 JSON-LD를 출력합니다.
    머리글은 [Header.astro](src/components/Header.astro)에서, 주 메뉴의 링크는
    [Navigation.astro](src/components/Navigation.astro)에서 바꾸세요.
    [Sidebar.astro](src/components/Sidebar.astro)는 작성자 소개 링크를 넓은 화면에서는 본문 오른쪽에,
    좁은 화면에서는 본문 아래에 표시합니다. [Footer.astro](src/components/Footer.astro)는
    `socialLinks`가 비어 있으면 푸터를 출력하지 않습니다.
-   글 목록을 표시하려면 [PostList.astro](src/components/PostList.astro)에 글 배열을 `posts`로 넘기세요.
    날짜와 제목만 표시하려면 아카이브처럼 `compact`를 함께 넘기세요.
    이전·다음 페이지 링크가 필요하면 [Pagination.astro](src/components/Pagination.astro)에
    `paginate()`가 만든 `page`를 넘기세요.
    목록과 본문에 공통으로 표시하는 발행일, 제목, 요약, 태그와 카테고리 링크는
    [PostSummary.astro](src/components/PostSummary.astro)에서 바꾸세요.
-   주소별 페이지 구성과 Markdown 본문 렌더링은 [src/pages/](src/pages/)에 있습니다.
    글의 공개 조건이나 정렬 순서를 바꾸려면 [src/lib/posts.ts](src/lib/posts.ts)를 수정하세요.

테마 패키지나 LLM API 키는 필요하지 않습니다.

[paginate]: https://docs.astro.build/en/reference/routing-reference/#paginate

## PR 변경 사항 검증하기

PR의 최신 커밋을 체크아웃한 상태에서 다음 명령을 실행하세요.

```sh
npm ci
npm run verify
```

`npm run verify`는 `npm run check`, `npm test`, `npm run build`를 순서대로 실행합니다.
[PR 템플릿](.github/pull_request_template.md)의 로컬 검증 항목에 결과와 커밋 SHA를
남기세요. 새 커밋을 추가하면 다시 검증하세요. PR에서는 GitHub Actions를 실행하지 않습니다.

[검색 페이지 성능 측정](docs/performance.md)에서 Lighthouse와 빌드 크기의 변경 전후 결과 및 재현 방법을 확인할 수 있습니다.

## 배포 결과 미리 보기

`npm run verify`가 통과한 뒤 다음 명령을 실행하세요.

```sh
npm run preview
```

`npm test`는 임시 설정과 글로 메타데이터, 소셜 링크, 작성자 소개, 페이지 분할, 본문 렌더링,
연월별 아카이브, 태그와 카테고리 탐색, 관련 글 추천, 초안 제외를 검사합니다.
빌드한 검색 색인에 한글과 영어 검색어를 입력해 제목과 본문으로 글을 찾을 수 있는지도 확인합니다.
잘못된 frontmatter에서 빌드가 실패하는지도 확인합니다. 실제 글은 수정하지 않습니다. `npm run preview`는 배포할 `dist/`를 로컬에서 보여 줍니다.

`CHROME_BIN`을 로컬 Chrome 또는 Chromium 실행 파일의 경로로 설정한 뒤 `npm test`를 실행하면
모바일, 태블릿, 데스크톱 너비에서 빌드한 각 페이지가 가로 스크롤 없이 표시되는지 검사합니다.
검색 결과의 긴 제목, 모바일 메뉴의 터치 영역, 글 본문과 목차 배치도 확인합니다.
브라우저 검사는 시스템 테마와 수동 선택, 제목과 날짜 배치, 이미지 비율, 디자인 토큰,
표의 줄바꿈과 열 정렬, 코드 블록 안의 가로 스크롤과 클립보드 복사도 다룹니다.

같은 명령으로 [접근성 검사](tests/accessibility.mjs)를 실행합니다. axe-core가 글 목록, 본문,
검색 결과, 404 등에서 두 테마의 WCAG A·AA 자동 검사 항목을 확인합니다. 키보드로 본문과
목차의 목적지에 포커스가 가는지, 넓은 표를 방향키로 스크롤할 수 있는지 확인합니다.
화면에 다 들어오는 표를 Tab으로 건너뛰고 검색 결과를 열 수 있는지도 검사합니다.
일반 크기 텍스트의 최소 대비 기준은 4.5:1이고 검색창과 코드 복사 버튼 테두리는 3:1입니다.

브라우저 검사는 스크린 리더의 음성 출력을 재생하지 않습니다. 수동으로 확인할 때는 글에서
제목 목록과 링크 목록을 각각 여세요. 절 제목과 해당 고유 링크가 별도 항목으로 나와야 합니다.
검색창에 검색어를 입력하면 입력 위치는 그대로 있고 결과 수가 안내되어야 합니다.

미리보기에서 `/posts/notes/missing-post/`처럼 존재하지 않는 글 주소를 열면 사이트 메뉴와
홈 링크가 있는 `dist/404.html`이 표시됩니다. 글 주소 끝의 `/`를 생략하면 Astro 미리보기가
기본 404 화면을 표시합니다.

## GitHub Pages로 전환하기

[기존 저장소][legacy]의 `master`는 Jekyll로 `gh-pages`를 생성하고
`nonetype.kr`을 사용합니다. 이 초기 프로젝트에는 기존 글과 이미지가 없습니다.
기존 주소를 유지할 준비가 되기 전에는 배포를 켜지 마세요.

1.  새 소스를 기존 `master`나 `gh-pages`를 덮어쓰지 않는 별도 브랜치에 두세요.
    예를 들어 `astro-blog`를 사용할 수 있습니다. 전환 전에는 로컬에서 `npm run verify`로
    검증하세요.
2.  [src/site.ts](src/site.ts)의 `url`을 배포 주소에 맞추세요.
    GitHub 기본 주소는 `https://nonetype.github.io`, 기존 맞춤 도메인은 `https://nonetype.kr`입니다.
    두 주소 모두 사용자 사이트이므로 저장소 이름을 `base`에 붙이지 않습니다.
3.  전환할 때 기존 Jekyll 배포를 중지하고 **Settings > Pages > Source**에서
    **GitHub Actions**를 선택하세요. **Custom domain**을 앞에서 고른 주소에 맞추세요.
    `github.io` 주소만 사용하려면 기존 맞춤 도메인을 해제하세요.
4.  새 소스가 저장소의 기본 브랜치에 있는지 확인하세요.
    **Settings > Environments > github-pages**에서 기본 브랜치만 배포하도록 허용하세요.
5.  **Settings > Secrets and variables > Actions > Variables**에
    `ASTRO_PAGES_BRANCH`를 만들고 기본 브랜치 이름을 대소문자까지 일치하게 넣으세요.

[Astro Pages 워크플로](.github/workflows/astro-pages.yml)는 `ASTRO_PAGES_BRANCH`에 지정된
기본 브랜치로 푸시할 때만 `npm run verify`를 실행합니다. 검증에 성공하면 `dist/`를
업로드하고 GitHub Pages에 배포합니다. 변수가 비어 있거나 기본 브랜치 이름과 일치하지
않으면 빌드와 배포를 건너뜁니다. 브랜치 삭제와 태그 푸시도 게시 대상이 아닙니다.

[legacy]: https://github.com/nonetype/nonetype.github.io
