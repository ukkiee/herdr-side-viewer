# 보안 정책

[English](SECURITY.md) | **한국어**

## 지원하는 버전

`main`의 최신 버전만 지원합니다. Side Viewer에는 태그나 릴리스가 없습니다. 고친 내용은
`main`에 들어갑니다. 받으려면 클론에서 `git pull`을 한 뒤 `node install.mjs`를 다시
실행하세요.

## 취약점 신고

**취약점은 공개 이슈, 풀 리퀘스트, 토론에 올리지 마세요.** GitHub을 통해 관리자에게
비공개로 신고해 주세요. 저장소의 **Security** 탭에서 **Report a vulnerability**를 누르거나,
[https://github.com/ukkiee/herdr-side-viewer/security/advisories/new](https://github.com/ukkiee/herdr-side-viewer/security/advisories/new) 주소로 바로 가면 됩니다.

신고에 담아 주세요:

- 무엇이 문제이고, 그것으로 누가 무엇을 할 수 있는지(영향)
- 재현 단계. 누구나 만들 수 있는 파일로 시작하면 좋습니다.
- Herdr 버전(`herdr-app --version`)과 OS. 원격 공간이 얽혔다면 그 공간이 도는 기계의 OS도
- 설치한 Side Viewer 커밋(그 클론의 `git rev-parse HEAD`)

## 답변

답변과 수정은 할 수 있는 만큼 하며, 정해진 기한은 없습니다. 이후 이야기는 그 비공개 신고
안에서 이어집니다.

## 이 mod가 실행하고 쓰는 것

README의 [추가하기 전에](README.ko.md#추가하기-전에) 절에 이 mod가 이 Mac과 다른 기계에서
실행하고 쓰는 것이 있습니다. 실행하는 프로그램, 내 파일, Herdr의 키·레이아웃·공유 상태,
데이터 폴더, 네트워크로 나가는 것입니다.
