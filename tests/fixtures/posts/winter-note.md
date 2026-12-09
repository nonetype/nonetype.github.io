---
title: 한겨울 기록
date: 2025-02-28
---

| 관측소 | 기록 파일 | 적설량 |
| :--- | :---: | ---: |
| 북쪽 능선 | `north_ridge_snow_depth_observations_20250228.csv` | 14 cm |
| 남쪽 계곡 | `valley.csv` | 6 cm |

| 날짜 | 날씨 |
| --- | --- |
| 오늘 | 맑음 |

1.  적설량 측정
    -   눈금자를 세웁니다.
2.  관측값 기록

-   전날 기록과 비교
-   [x] 눈금 **확인**
    -   [ ] 줄자 점검
-   [ ] 사진 정리

> 바람이 약한 곳에서 측정했습니다.

![북쪽 능선과 남쪽 계곡의 적설량 비교](./snow-depth.svg)

![Screenshot of the snow-depth dashboard](./image.png)

<svg role="img" aria-label="능선 단면" width="840" height="280" viewBox="0 0 840 280">
  <path d="M0 270L300 20L840 270Z" fill="currentColor" />
</svg>

[관측자 정보](/about/)에서 작성자를 확인할 수 있습니다.
자료에는 ~~밀리미터~~ 센티미터 단위로 `depthCm`를 기록합니다.

-   [ ] 기록 보완: <label for="note">관측 메모</label> <input id="note">

```js
const observation = { station: 'north_ridge', date: '2025-02-28', depthCm: 14 };
```

```
  북쪽 <능선> & 계곡

    14 cm

```

```snow-log
능선 관측 종료
```
