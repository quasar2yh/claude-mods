# claude-mods

Claude Code 데스크톱 앱용 모드(mod) 모음입니다.

## neon-cosmos

사이버펑크 우주 테마입니다.

- **색상**: 남색에 가까운 검정 배경 위에 네온 핑크, 시안, 민트, 앰버를 쓴 다크 모드 전용 팔레트
- **움직이는 배경**: 반짝이는 별, 고리를 두른 네온 행성, 유성, 아래로 흐르는 네온 격자 지평선. "동작 줄이기" 설정에서는 멈춘 그림으로 보입니다.
- **말풍선**: 내 메시지는 핑크 글로우, Claude 답변은 시안 테두리, 도구 실행 줄은 코드 글꼴
- **소리**: 낮은 신스 패드와 가끔 울리는 벨 소리. 전송, 완료, 질문, 오류 때 짧은 효과음. 세션 제목 줄의 스피커 버튼으로 켭니다.
- **사용량 바** (입력창 위)
  - 세션 토큰: 입력, 출력, 캐시 읽기, 캐시 쓰기. 모드가 로드된 뒤부터 셉니다.
  - 컨텍스트 사용률과 예상 비용(추정치이며 실제 청구 금액이 아님)
  - 5시간 한도, 7일 한도 사용률과 초기화까지 남은 시간(구독 요금제에서만 표시)
  - `/usage-bar` 명령으로 숨기거나 다시 켭니다.

## 설치

터미널 세션의 프롬프트에서:

```
/plugin install neon-cosmos --marketplace quasar2yh/claude-mods
```

셸에서:

```bash
claude plugin install neon-cosmos --marketplace quasar2yh/claude-mods
```

`Add marketplace?`가 나오면 `y`를 누르고, 설치 범위는 Enter로 user scope를 고르세요.

`/plugin`이 동작하지 않는 데스크톱 앱에서는 프롬프트 상자 옆의 **+**를 누르고 **Plugins**로 갑니다. **Add marketplace**에 `quasar2yh/claude-mods`를 입력한 다음 **Add plugin**을 누르세요.

user scope로 설치하면 데스크톱 앱의 로컬 세션에도 테마가 적용됩니다.
