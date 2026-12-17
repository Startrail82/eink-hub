# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/): server and
web share a single number (see `VERSION` at the repository root).

Generated automatically from commit messages. The 0.1.0 entry is written by
hand: it summarises everything before the first release. Notes under
Unreleased are also written by hand and move into the next release.

## [1.2.0] - 2026-12-17

### Added

- **imaging**: Labels over a fading veil instead of a solid pill ([d20ce1c3](https://github.com/yayitazale/eink-hub/commit/d20ce1c3a59aea62b8f3a1c967ba91c236892932))
- **web**: Reorder Canvases from Mis Canvas ([e121bc72](https://github.com/yayitazale/eink-hub/commit/e121bc7261bcb31a390fc60bcd86e8a26c2ff17c))
- **web**: Scroll the page while dragging a Canvas near the edge ([424d6dad](https://github.com/yayitazale/eink-hub/commit/424d6dad2d157fe43e4e64fd7408a37dd2d0a99b))
- Pause a Canvas for a while, and a page of its own for every schedule ([633f5ca0](https://github.com/yayitazale/eink-hub/commit/633f5ca0886df032be432ff5ccb666df7c15347e))
- Pausing lives on the schedules, with an end or none ([222cb449](https://github.com/yayitazale/eink-hub/commit/222cb4497635d7a81633dfd06b509bc6a0e2d05a))
- **web**: Coming changes as a Canvas tab of its own, before its schedules ([9cc96f9f](https://github.com/yayitazale/eink-hub/commit/9cc96f9fb9960283a6fe1b162d3349be74b72ccf))
- Pause a Canvas with no end, one pause picker, own date picker on desktop ([bbc5dc04](https://github.com/yayitazale/eink-hub/commit/bbc5dc0411674d6131744a45571f5f19d551aefd))
- **db**: Battery_low_since and push subscriptions ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([8e746ba1](https://github.com/yayitazale/eink-hub/commit/8e746ba13a07df77815c9100ed77c5f9c3609774))
- Detect low-battery crossings with hysteresis ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([f914a021](https://github.com/yayitazale/eink-hub/commit/f914a021c3febeacd3da882af139a8910adc17c6))
- Send battery alerts through Web Push and a webhook ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([a24b12fc](https://github.com/yayitazale/eink-hub/commit/a24b12fcaed7910ddd27a307d4c6079df2b916fa))
- Alert settings, test button and push subscription routes ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([bf4b5b1c](https://github.com/yayitazale/eink-hub/commit/bf4b5b1c107aa4bd1a093ce45b64674510a49791))
- **web**: Push handling in the service worker ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([c4759979](https://github.com/yayitazale/eink-hub/commit/c4759979a2f4c7cd4ae97184a7b6987476a755f3))
- **web**: Low-battery indicator, popup and notification settings ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([64f74ced](https://github.com/yayitazale/eink-hub/commit/64f74cedaac8c475600816bcec55faf8f83edf20))
- **web**: Group photo sources in Settings as collapsible rows ([#93](https://github.com/yayitazale/eink-hub/issues/93)) ([12c8e9a3](https://github.com/yayitazale/eink-hub/commit/12c8e9a3a2f1a4d9c2f841adbf5c735bf18cf54f))

### Fixed

- **web**: A paused schedule card no longer shows the shadow of the card above ([56bf5de9](https://github.com/yayitazale/eink-hub/commit/56bf5de9bbd42d463528be86e046897fcdaeff58))
- **web**: Schedule cards without a shadow, like the other list rows ([61590fa6](https://github.com/yayitazale/eink-hub/commit/61590fa6e45fc63b325cd3b79de3433298419a61))
- **web**: Schedule cards really drop the shadow ([b9d7fbfc](https://github.com/yayitazale/eink-hub/commit/b9d7fbfc42e2d717faf06d40f7f4ed12641bbf2d))
- **web**: Schedule cards look and hover like the timeline rows ([971460a3](https://github.com/yayitazale/eink-hub/commit/971460a341f84dafb63f6412a15190eb5f7a8090))
- **web**: A pending change in the timeline no longer overlaps the line ([34ceadaf](https://github.com/yayitazale/eink-hub/commit/34ceadaf3541feb3bb4a2735811b127f56815507))
- **web**: A pending change comes before "now" in the timeline ([7e668c0f](https://github.com/yayitazale/eink-hub/commit/7e668c0f5fd75152310d7cca69a991399fc1a9a9))
- **web**: Schedule cards keep the card look on the Schedule page ([43303009](https://github.com/yayitazale/eink-hub/commit/43303009c2c790f930c19cf335a7c170afd9a751))
- **web**: Timeline rows fit on a phone ([4fbec0f2](https://github.com/yayitazale/eink-hub/commit/4fbec0f2907bfdb8d00062426b9de4e456a43aa5))
- A Canvas pause takes in its schedules paused for a while; Resume in the schedule's pause notice ([d3c4c97c](https://github.com/yayitazale/eink-hub/commit/d3c4c97c8b8187551e1aa099a7321f435610a61b))
- **web**: The whole schedule card opens the schedule ([c3551dcc](https://github.com/yayitazale/eink-hub/commit/c3551dcc7832eb736a44dbd47386c2b779b4f089))
- Battery alert setting keys match the spec ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([02df44b5](https://github.com/yayitazale/eink-hub/commit/02df44b5b64f116200fa84ebae785ececf62b9d5))
- Webhook Title header survives non-Latin titles ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([0eba9f9e](https://github.com/yayitazale/eink-hub/commit/0eba9f9e3f2a911ec55a9004a60d9e842b370a36))
- **web**: Translated messages for denied push permission and test result ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([6df43319](https://github.com/yayitazale/eink-hub/commit/6df43319dac775cc3bf52f2345f3190fea6fa079))
- Log push failures, guard the frame path, validate subscriptions, push timeout ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([637ff2a6](https://github.com/yayitazale/eink-hub/commit/637ff2a6ce8ca2797bc0edfb2c9c9334350a92e4))
- **web**: Stale low-battery text, SW click handling, VAPID key change, hint wording, docs ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([c385c457](https://github.com/yayitazale/eink-hub/commit/c385c4571ec00bf76788084d917a469ca5b99e8b))
- **web**: Push button wraps so Settings fits on a phone ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([e79d6809](https://github.com/yayitazale/eink-hub/commit/e79d6809e7eb43326db8e7526b9f146cca784935))
- **web**: PNG-only manifest icons so Firefox on Android shows the app icon ([eed07594](https://github.com/yayitazale/eink-hub/commit/eed075943420fc3b2c486789ced6e88dd3bda678))
- **web**: Short push button, explanatory text and a visible Turn off ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([07437051](https://github.com/yayitazale/eink-hub/commit/07437051da6eef9fe328faf890dbfed3e95bf7e0))
- **web**: Save and Send test follow the Settings button conventions ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([7ac87f8c](https://github.com/yayitazale/eink-hub/commit/7ac87f8c383aee1b458db88a6c2023459919cf42))
- **web**: The weather source row in Settings is called Weather ([fd93b3bc](https://github.com/yayitazale/eink-hub/commit/fd93b3bc3c878e7c663ce8615265628560bf9a1d))

### Documentation

- A Canvas pause takes in schedules paused for a while ([5493cb76](https://github.com/yayitazale/eink-hub/commit/5493cb76d5c19aa453576ea959d76d18f9b9ccbf))
- Design for low-battery alerts (push, webhook, popup) ([8586f2aa](https://github.com/yayitazale/eink-hub/commit/8586f2aafe6e5c67bccc22f8313ea316c2fe248a))
- Implementation plan for low-battery alerts ([24cec4e5](https://github.com/yayitazale/eink-hub/commit/24cec4e5e4b7b4ae1de43108ad4515825f79d218))
- Low-battery notifications guide ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([e6de44fb](https://github.com/yayitazale/eink-hub/commit/e6de44fbac9cdff1a823d6f0d1bb76c8c00382bc))
- Notification taps open a Firefox tab on Android ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([c0d82655](https://github.com/yayitazale/eink-hub/commit/c0d82655274f895068a757aedc75e4e4e38261a3))
- **api**: Low-battery alert and push subscription endpoints in OpenAPI ([#92](https://github.com/yayitazale/eink-hub/issues/92)) ([b9a027fb](https://github.com/yayitazale/eink-hub/commit/b9a027fb2595da296751ca7730335c7af7cd8b40))
- Pausing, low-battery alerts and the AI images row in Settings ([95a8af15](https://github.com/yayitazale/eink-hub/commit/95a8af1538af46bdde3dfc9a583d3550435150d8))
- New GIFs for a new collection and a new schedule ([32748c40](https://github.com/yayitazale/eink-hub/commit/32748c408e3c22b17e9cdb53886caedcdff0872d))
- New Add a Canvas GIF without the old Test Canvas ([098e5138](https://github.com/yayitazale/eink-hub/commit/098e5138e0c091331713ce21e38c3828f4b2b503))
- One-line support badges, HTTPS link and Logs after notifications ([e239824d](https://github.com/yayitazale/eink-hub/commit/e239824dddde716a75d06f6e695394153afa03fa))
- Weather source in the Weather report guide, Location only about places ([dae27fa0](https://github.com/yayitazale/eink-hub/commit/dae27fa09bab5d3c68e237d3dc963d50cafe287c))
- Clearer pausing in Collections & schedules ([de816ee2](https://github.com/yayitazale/eink-hub/commit/de816ee2a2f95e8d96baee02f1eb5bb44bac847d))
- Label on the photo as a guide page of its own ([62b30c62](https://github.com/yayitazale/eink-hub/commit/62b30c620737cdf129cab7ac50606d7cc30e708d))
- Sending a picture page under Adding a Canvas ([89473175](https://github.com/yayitazale/eink-hub/commit/89473175472ed7f106e40d0c7f2b0584ac088248))
- Weather page with the weather source first, then the report ([40f093e1](https://github.com/yayitazale/eink-hub/commit/40f093e13a5df8cacd6263c6548ef36a2f4d3c12))
- Send an image step in Getting started ([5653406f](https://github.com/yayitazale/eink-hub/commit/5653406f8b98a40c7196b028346677080b8e8f03))
- Collections and Schedules as separate guide pages ([f5ea0d32](https://github.com/yayitazale/eink-hub/commit/f5ea0d3210eef915ef05efaecc95b6042ee7d903))
- Sending a picture mentions collections in one line ([245e50e5](https://github.com/yayitazale/eink-hub/commit/245e50e5829288d45edb90b1f42fca99d2f231f6))
- Users & passkeys under an Access & users menu group ([778558cb](https://github.com/yayitazale/eink-hub/commit/778558cb9b5d72b55d4f446256c981a8b702aee8))
- Drop the upgrading from 0.6 note in Users & passkeys ([71054464](https://github.com/yayitazale/eink-hub/commit/7105446469d55ab6fe3f4af2087e9095dbcdb69a))
- Getting started without the location and Bluetooth wake steps ([b16a5e55](https://github.com/yayitazale/eink-hub/commit/b16a5e55e02ccb934572a66c6cc04a188fb61ec0))
- Getting started without the When something fails step ([fac64511](https://github.com/yayitazale/eink-hub/commit/fac64511b67c3fd1156d2580c669c48520526b61))
- Schedule step in Getting started without the label ([cf7f00b1](https://github.com/yayitazale/eink-hub/commit/cf7f00b12c3295e23be30d926093b3509803379a))

### Maintenance

- **deps**: Npm audit fix for vite and semver advisories ([53ec7260](https://github.com/yayitazale/eink-hub/commit/53ec7260ebc2eab471044674da5adcbd1cf80f00))

## [1.1.0] - 2026-12-10

### Added

- **imaging**: One shared caption with a title and text plate, in Manrope ([a998641d](https://github.com/yayitazale/eink-hub/commit/a998641d9a664ae5c09473ebeef26a7d74ee721b))
- **virtual**: Virtual frames, a Canvas shown in a browser ([efeea89e](https://github.com/yayitazale/eink-hub/commit/efeea89e05373bed8417c660046f3437ffad74d0))
- **sources**: NASA Astronomy Picture of the Day ([25be2901](https://github.com/yayitazale/eink-hub/commit/25be2901c34be1704ac044cd561824dfde3a9621))
- **sources**: Wikimedia Commons picture of the day ([3d1fe1a8](https://github.com/yayitazale/eink-hub/commit/3d1fe1a8fa09c4970a0c7023d2c4ce93cc902acf))
- **ui**: New collection as narrow as Add a Canvas, with square source cards ([8b30714e](https://github.com/yayitazale/eink-hub/commit/8b30714ed2144b1e187f7747f11d81ff660b26fb))
- **commons**: A random day on video days, shorter titles, steadier checks ([c531a0d4](https://github.com/yayitazale/eink-hub/commit/c531a0d4acc778e641622739deba6be926980139))
- **ui**: Source cards that fit in a square ([c4e8c07a](https://github.com/yayitazale/eink-hub/commit/c4e8c07aafa523e91eb29657c41fed4f0e92f136))
- **collections**: One "Pictures to keep" for every source, 0 keeps them all ([fc1981c9](https://github.com/yayitazale/eink-hub/commit/fc1981c960dd6347ba1de97d0414d07c67d888ff))
- **sources**: Add a weather report source ([df5fccc6](https://github.com/yayitazale/eink-hub/commit/df5fccc6de4c2d4dbc6d6c6d2e3cdaa90176c1fc)) by [@Startrail82](https://github.com/Startrail82)
- **sources**: Weather report form and picture, hub-wide units ([9e44842a](https://github.com/yayitazale/eink-hub/commit/9e44842a3872128f9969417036214d2eaba1eb88))
- **sources**: A weather report keeps its orientation ([c792111c](https://github.com/yayitazale/eink-hub/commit/c792111c5e9a9a514c77099b29eeac1d34dafb6f))
- **sources**: A weather report is made again when its Canvas changes size ([6e405c4b](https://github.com/yayitazale/eink-hub/commit/6e405c4b2789c422797431b6bd61f2e09ec86584))
- **sources**: A weather report shows its newest picture, and is not sent again ([80b89ae9](https://github.com/yayitazale/eink-hub/commit/80b89ae9ed8a941ca6447c33fb2bc411c6a24160))
- **sources**: Unsplash source ([f4dcd37e](https://github.com/yayitazale/eink-hub/commit/f4dcd37e8000fa47805cfb341f2744a0b5eb722b))
- **sources**: Google Photos source from a shared album ([9f88ac59](https://github.com/yayitazale/eink-hub/commit/9f88ac59dcc780f018a658a9263e80545e0fa455))
- **sources**: Turn each source on or off in Settings ([3d7f5590](https://github.com/yayitazale/eink-hub/commit/3d7f5590c52241c4c9b5f0eac0b3da04e7435b9a))

### Fixed

- **display**: A picture of the day shows the last picture added first ([7648f52d](https://github.com/yayitazale/eink-hub/commit/7648f52d1c173bfae10e34e86cffda662f579291))
- **ui**: No empty space under a source step, source cards of one size ([16d956fc](https://github.com/yayitazale/eink-hub/commit/16d956fca3130373b1940c92782d3b5b7c57ba0e))
- **ui**: Collection cards line up when a subtitle is long ([06b6d4ad](https://github.com/yayitazale/eink-hub/commit/06b6d4ad2969a0bdf792a359b46d0b8946da5920))
- **ui**: Copy buttons work on the hub's plain http address ([c37d4c4d](https://github.com/yayitazale/eink-hub/commit/c37d4c4d24dbf3a787124de756b01d9f5aa43a22))
- **frames**: A virtual Canvas changes at the scheduled time ([4e945bd5](https://github.com/yayitazale/eink-hub/commit/4e945bd5707e96366e18637e7d3e4a66038c7359))
- **sources**: Review points for the weather report ([b5f33ecd](https://github.com/yayitazale/eink-hub/commit/b5f33ecd10cf3432522467cd3edfbf373582e6a4)) by [@Startrail82](https://github.com/Startrail82)
- **frames**: A newly paired virtual screen no longer keeps the old screen size ([bc63cf83](https://github.com/yayitazale/eink-hub/commit/bc63cf83778bf648725fbff42e6e8c064d93b25b))
- **web**: "Crop" in the send dialog no longer turns the screen black ([491d02b0](https://github.com/yayitazale/eink-hub/commit/491d02b0d0f1adbaff2c2daec33522a2c6b8a051))
- **sources**: Pictures without a date of their own are no longer dated today ([355d8a66](https://github.com/yayitazale/eink-hub/commit/355d8a6631d70007e11a8b0359314740dd3773d1))
- **i18n**: The Unsplash key hint no longer says the app is free ([89cdad36](https://github.com/yayitazale/eink-hub/commit/89cdad36e4a9e49ae2ec0598a197eee8db096b86))

### Documentation

- Split the guide into Deployment, Accessing and Sources ([c09f4dfa](https://github.com/yayitazale/eink-hub/commit/c09f4dfadb68caa0b6e3c4834c2b8bd08b452d0d))
- Lead Getting started with collections and schedules, slim the weather ([e4cc65ad](https://github.com/yayitazale/eink-hub/commit/e4cc65ad283c980c7ab6843ea6c350d495068a02))
- **guide**: Link every kind of frame in Add a frame to its page ([21a2bf0d](https://github.com/yayitazale/eink-hub/commit/21a2bf0d54673c3154326387a62623e2f9c0501d))
- **guide**: No frame links in Accessing the hub's intro ([6202e9c7](https://github.com/yayitazale/eink-hub/commit/6202e9c7d9e87518a61f969221cb05eb48aff121))
- **guide**: Link the paths table in Hub addresses to the API section ([60498c30](https://github.com/yayitazale/eink-hub/commit/60498c303fb5dafe267c8f00aefaedfc7507faed))
- **guide**: Say each thing in one place ([d348ab9b](https://github.com/yayitazale/eink-hub/commit/d348ab9b0033fbccf488cecc372c81c0ac26f262))
- **guide**: Getting started as a short path, usage pages under Guide ([496a3b88](https://github.com/yayitazale/eink-hub/commit/496a3b88653a08cfb51f975fe50e1dec82019f29))
- **virtual**: Virtual frames page, API reference and Test Canvas mentions ([81d864dd](https://github.com/yayitazale/eink-hub/commit/81d864ddb8101ac6d14da4436782c4b472b6e527))
- **apod**: NASA picture of the day page, source tables and API reference ([8f6e00c1](https://github.com/yayitazale/eink-hub/commit/8f6e00c1c64757a4eeea3e9a260df499bdb0bc22))
- **commons**: Wikimedia Commons picture of the day page, source tables and API reference ([f07859b1](https://github.com/yayitazale/eink-hub/commit/f07859b160c40f4d1d7e53e5ea36827377c74eb3))
- **readme**: Status badges and every source in the feature list ([a985909a](https://github.com/yayitazale/eink-hub/commit/a985909a97355ec2425010a8396b9f8d504d61ba))
- **sources**: Name every source where the docs list them ([7e300d41](https://github.com/yayitazale/eink-hub/commit/7e300d41261c261c51d9605f96c4983a335eec66))

### Maintenance

- **docs**: Build only the docs of the last 5 releases ([39157a90](https://github.com/yayitazale/eink-hub/commit/39157a905b45dfd8eafee86da3b59fb2eb772401))
- **pages**: Deploy the docs in a job of its own, and allow running it by hand ([b72bddfa](https://github.com/yayitazale/eink-hub/commit/b72bddfa8d734b434d6d8f706bd75e3d2bbc9183))

### Added

- **imaging**: Pictures can carry a title, a description and a credit. With **Title and text** on under **Label on the photo**, they are drawn as a card in the bottom-left corner, as wide as its text, with the date, place and weather underneath. One shared caption draws this card and the existing label in the Canvas's colours. Sources such as a picture of the day will fill them ([#55](https://github.com/yayitazale/eink-hub/issues/55))

### Changed

- **imaging**: Text on pictures (labels and the welcome picture) is drawn in Manrope, the hub's own typeface, instead of Inter. Pictures are rendered again once.

## [1.0.0] - 2026-12-07

### Added

- **frames**: A frame's resolution can be set when the device doesn't report it. For a BLOOMIN8 whose firmware leaves it out, picking the screen size fills in that panel's resolution, which stays editable, and adding such a Canvas asks for its size right away (detected automatically, and locked, when the Canvas reports its panel model) (a 28.5" Canvas no longer stays at 1200 × 1600). A SwitchBot's follows its size. A resolution the device reports is shown as detected and can't be changed. Thanks to [@Startrail82](https://github.com/Startrail82) for finding and first fixing it in [#48](https://github.com/yayitazale/eink-hub/pull/48) ([#49](https://github.com/yayitazale/eink-hub/issues/49))
- **logs**: Translated service errors and a Logs page with an error log ([e4d4d3be](https://github.com/yayitazale/eink-hub/commit/e4d4d3be1ae18767d832a27d92f1925580e76ba4))
- **simulator**: Test Canvases sleep and wake like the real one ([d861731c](https://github.com/yayitazale/eink-hub/commit/d861731c52f0edabd220724c79d887d1cb7befd1))
- **canvas**: Gallery thumbnails, and a preview before showing on the Canvas ([1bdb18f1](https://github.com/yayitazale/eink-hub/commit/1bdb18f16d29b494634c8560f2abdf94365b5b1d))
- **switchbot**: Upload pictures as base64, no public address needed ([3516cd12](https://github.com/yayitazale/eink-hub/commit/3516cd1257593154fef39bac789a4aaa319a755b))
- **switchbot**: Log SwitchBot's answers to uploads, and note the change in the changelog ([d7cfa543](https://github.com/yayitazale/eink-hub/commit/d7cfa543b630ef0d1f900576dfd65bcaee6c927f))
- **openframe**: Require the panel resolution on every poll ([e7f43519](https://github.com/yayitazale/eink-hub/commit/e7f435192a0d045e08b4a3bc787d678d97b4f061))
- **frames**: Set the resolution from the screen size, or by hand ([5216f585](https://github.com/yayitazale/eink-hub/commit/5216f5857ca1d8b0fffb0f529465404cfeb1f9bc))
- **frames**: Lock the screen size detected from the panel part number ([26a03d4d](https://github.com/yayitazale/eink-hub/commit/26a03d4d25cae997a7e0897b1038d8c89302f4ff))
- **sources**: Uploads as a source, and what a source can do (pick, fill) ([60fc2c6e](https://github.com/yayitazale/eink-hub/commit/60fc2c6ea4bacf0626a0ea9938515d4e8beb9679))
- **sources**: Tabs from GET /api/sources and a generic browse API ([cdd98452](https://github.com/yayitazale/eink-hub/commit/cdd98452050147b0bdd6f4608e6f40c260c90ccc)) by [@Startrail82](https://github.com/Startrail82)
- **collections**: Source-first New collection, Photo sources settings, manual-only fix ([beac36f4](https://github.com/yayitazale/eink-hub/commit/beac36f47477de63fe011bcf4a59c9608cd4848e))
- **collections**: Name new collections in place, primary Sync, "Add more" ([fa78ffd1](https://github.com/yayitazale/eink-hub/commit/fa78ffd1e80ebddd15a87e7d7057deda58f7e227))
- **collections**: Pick pictures from your other collections in "Add more" ([b1e81cbc](https://github.com/yayitazale/eink-hub/commit/b1e81cbc0d6297c3db41a289c35a2cdaa0c6f0d1))

### Changed

- **ui**: **Breaking for the menu and for bookmarks:** the **Library** and the **Immich** page are now one menu entry, **Collections**. It holds what a Canvas shows: **hand-picked** collections (single pictures from any source) and **automatic** ones (filled by one source with its settings). **New collection** starts by asking where the photos come from (**Uploads**, **Immich**, **AI images**, or an empty collection) and then shows that source's step: upload or pick photos, browse Immich to make a synced collection or pick single photos, or describe the AI pictures. In a hand-picked collection, **Add more** opens the same pickers, plus your other collections (AI ones included) to pick pictures from. From any collection, selected pictures can be added to a hand-picked one. **Settings** has one **Photo sources** tab with the Uploads, Immich and AI blocks instead of the separate Immich and AI tabs; uploading can be turned off there, and it shows how much space uploads take and can delete them all. Only a hand-picked collection accepts single pictures: every way of adding them now refuses an automatic collection. Collections you already have are unchanged and keep working on every Canvas. The API gains `GET /api/sources` (what each source can do and whether it is set up), a generic way to look through a source and pick its pictures (`GET /api/sources/:id/items` and `POST /api/sources/:id/import`), `GET /api/settings/uploads` and `DELETE /api/settings/uploads/items`, and `uploadsEnabled` in `/api/settings`; `/api/immich/search` and `/api/immich/import` keep working as before, and `GET /api/images` gains `origin=uploads`. The old pages are now `/collections` (a collection opens with `?album=ID`); `/library`, `/sources` and `/immich` redirect there, so bookmarks keep working. ([#52](https://github.com/yayitazale/eink-hub/issues/52)) Thanks to [@Startrail82](https://github.com/Startrail82), who proposed it and built it in [#53](https://github.com/yayitazale/eink-hub/pull/53) and [#54](https://github.com/yayitazale/eink-hub/pull/54).
- **openframe**: **Breaking for your own Open Frame clients:** `w` and `h` are now required on every `GET /of/v1/display`; a poll without them gets `400 {"error": "resolution_required"}`. The example ESP32 and Raspberry Pi clients already send them ([#49](https://github.com/yayitazale/eink-hub/issues/49))
- **switchbot**: The hub uploads pictures to SwitchBot's cloud itself (base64), so SwitchBot frames no longer need a public https address. Also supports the AI Art Frame 2, makes room in a full album by deleting the oldest picture, and logs SwitchBot's answers in Server logs ([#47](https://github.com/yayitazale/eink-hub/pull/47))
- **sources**: One interface for dynamic sources ([a44f6dbc](https://github.com/yayitazale/eink-hub/commit/a44f6dbcaa0a262cbc00cf1f4995e10fcaa49eb7))
- **sources**: Fill and browse as optional capabilities, Uploads as a browse-only source, GET /api/sources ([07c48b1c](https://github.com/yayitazale/eink-hub/commit/07c48b1cd9cc927bd7b43d7fdf1610542e27ca1e))

### Removed

- The "public address for cloud frames" setting and `CLOUD_URL`. If you only exposed `/u/img/` to the internet for SwitchBot (Tailscale Funnel, reverse proxy, Cloudflare Tunnel), you can turn that off ([#47](https://github.com/yayitazale/eink-hub/pull/47))

### Fixed

- **pull**: Deliver a picture queued while a pull Canvas slept once the hub finds it awake ([4814ec76](https://github.com/yayitazale/eink-hub/commit/4814ec7617a091c4d07dadc2da7c17e049c99e40))
- **collections**: Show Uploads as turned off, not chosen, when uploading is off ([cf7f64d9](https://github.com/yayitazale/eink-hub/commit/cf7f64d9e5f1501cbd783bfe2dbd9776e9dc1579))
- **collections**: The name field of a new collection like the other forms ([36ca7462](https://github.com/yayitazale/eink-hub/commit/36ca7462998d11309b8463f7aa103e3f8fb912f4))
- **collections**: List photo sources that are off or not set up last ([6c9cfa11](https://github.com/yayitazale/eink-hub/commit/6c9cfa119b1ea1d93b15f2e1e675e2898c772c55))
- **collections**: Keep the dialog at the source's step when browsing ([22cd14d8](https://github.com/yayitazale/eink-hub/commit/22cd14d8eff86556a5fe08d6a7f207d518dfb878))

### Documentation

- Move the image provider guide under Development, drop the GitLab notes ([3b8abd5b](https://github.com/yayitazale/eink-hub/commit/3b8abd5b44f5ce5a28c3453c3d02e8721414789f))
- Rewrite the contributing guide for outside contributors ([cef35a97](https://github.com/yayitazale/eink-hub/commit/cef35a97ccaee667dcecb9e4601f2663f5a45f94))
- Explain how to develop, test and send a weather or image provider ([91bb296b](https://github.com/yayitazale/eink-hub/commit/91bb296b53f9d60cdf96fe1897adfc2176233ea3))
- **changelog**: Describe the Collections page and Photo sources settings ([f8099785](https://github.com/yayitazale/eink-hub/commit/f80997858ef8cfc41319b6ee595bad6d009ad985))
- Animated GIFs instead of the old screenshots, and the Collections menu ([1c0e7aa3](https://github.com/yayitazale/eink-hub/commit/1c0e7aa309497a745b38a357575ca36fe7c31c47))

### Maintenance

- **web**: Leave the TypeScript build cache as upstream has it ([6f2f4998](https://github.com/yayitazale/eink-hub/commit/6f2f49980f02ea1409cad10b3acc2a88949b647f))

## [0.11.0] - 2026-12-03

### Added

- **ai**: Random choices in prompts with {pick: a | b | c} ([ab0e4cf5](https://github.com/yayitazale/eink-hub/commit/ab0e4cf54ef1860b4b3a8b861a77016cc45876de)) by [@Startrail82](https://github.com/Startrail82)
- **ai**: Negative prompt per ComfyUI collection ([ebd52c56](https://github.com/yayitazale/eink-hub/commit/ebd52c56aebf938de8e3a5b12ec66a57b1c41c92)) by [@Startrail82](https://github.com/Startrail82)
- **ai**: Click to add placeholders to the ComfyUI workflow ([d018153d](https://github.com/yayitazale/eink-hub/commit/d018153d34ef43ce80b07ea44149d83bc339b8d6))

### Fixed

- **ai**: Address review of the random choices ([c328b3ce](https://github.com/yayitazale/eink-hub/commit/c328b3ce2c7e202f475d3959922b4e0d63a88d47)) by [@Startrail82](https://github.com/Startrail82)
- **ai**: Address review of the negative prompt ([6cc759ef](https://github.com/yayitazale/eink-hub/commit/6cc759ef0026530c7e4aae7d32330f8c872494db)) by [@Startrail82](https://github.com/Startrail82)
- **ai**: Drop unclosed picks, and keep a feed prompt that comes out empty ([93ef806d](https://github.com/yayitazale/eink-hub/commit/93ef806dea9639a867bcbeacfd61d477eb23a1c4))

### Maintenance

- **deps**: Update the dependencies npm audit flags ([395203aa](https://github.com/yayitazale/eink-hub/commit/395203aabd1291d723327fb73efb0706ad26074d))

## [0.10.0] - 2026-11-30

### Added

- **ai**: AI-generated image collections ([93697f15](https://github.com/yayitazale/eink-hub/commit/93697f154a3fee3e84cbce68222458acd6cfc9b3)) by [@Startrail82](https://github.com/Startrail82)
- **ai**: Pick Gemini, OpenAI or a self-hosted service and list its models ([d533a2e7](https://github.com/yayitazale/eink-hub/commit/d533a2e75ed614a4da18931491ca93e5a00a190d))
- **weather**: Weather module with provider interface and Settings > Weather ([28d12803](https://github.com/yayitazale/eink-hub/commit/28d128035f13c901a7613ee5a0d47a2321e458df)) by [@Startrail82](https://github.com/Startrail82)
- **weather**: The weather in the photo label ([a0d22a22](https://github.com/yayitazale/eink-hub/commit/a0d22a228bed2e11da5adebd59bd743a86d1908f))
- **ai**: Weather placeholders in AI prompts ([10cc6cc0](https://github.com/yayitazale/eink-hub/commit/10cc6cc0fde008f710ff48f71f025759faec1c7d))
- **ai**: Fold the prompt placeholders into groups ([bfd6375c](https://github.com/yayitazale/eink-hub/commit/bfd6375c973cb6948300e42837b3cb8b47663b53))
- **ai**: {place} placeholder in AI prompts ([61ff0c67](https://github.com/yayitazale/eink-hub/commit/61ff0c679010225d11d27c720fd6c400077c5a39))
- **ai**: Weather in some hours for AI prompts ([a1d0a6fb](https://github.com/yayitazale/eink-hub/commit/a1d0a6fb2f0d3e8d4b3b75870371511fe47e6540))
- **ai**: The hours ahead move the date and time too ([55cc9ea4](https://github.com/yayitazale/eink-hub/commit/55cc9ea455927c52751e4113bba26e2f5478f936))
- **weather**: OpenWeatherMap as a weather source ([4f32ef1f](https://github.com/yayitazale/eink-hub/commit/4f32ef1fe71c0491c3e7784adbdf67963f8405bd))
- **weather**: Test the weather source connection ([59f503a8](https://github.com/yayitazale/eink-hub/commit/59f503a8bc9cbb1653ef50409b6c192ca1f8db7d))
- **weather**: One Call 3.0 as a fallback for OpenWeatherMap ([fad54b1b](https://github.com/yayitazale/eink-hub/commit/fad54b1b19a931a488a5060ba83a9879e0757f4f))

### Fixed

- **web**: Dark mode on the login and invite screens ([00618d71](https://github.com/yayitazale/eink-hub/commit/00618d7106485fad89f266f5c40c78325e9b5560))
- **ai**: Address review of AI collections (prune, providers, settings API) ([e1a5352d](https://github.com/yayitazale/eink-hub/commit/e1a5352d67a252479cbe5fa4629b120fbde0d6bc)) by [@Startrail82](https://github.com/Startrail82)
- **ai**: Forget the saved key when the address changes ([23692ff1](https://github.com/yayitazale/eink-hub/commit/23692ff1f788f6df8317742f5e71f3e354e374b7)) by [@Startrail82](https://github.com/Startrail82)
- **web**: Make the hover of secondary buttons visible in light mode ([e21fae50](https://github.com/yayitazale/eink-hub/commit/e21fae503065a6e7125b049e17d45f182b4d2dfc))
- **ai**: Explain placeholders, feeds and kept pictures; say Canvas, not frame ([a1834248](https://github.com/yayitazale/eink-hub/commit/a1834248044acd666efc47ea8576b5e167c55a64))
- **weather**: Address review (nulls, location refresh, unknown provider, shared fetch) ([96dcaabb](https://github.com/yayitazale/eink-hub/commit/96dcaabbf94cfce60a85381360c4f49eed05083f)) by [@Startrail82](https://github.com/Startrail82)
- **weather**: Clearer Settings > Weather texts ([840605fc](https://github.com/yayitazale/eink-hub/commit/840605fc1ff5d61c472c85cd0d94ec64528eb54a))
- **weather**: Show OpenWeatherMap's own reason when it refuses ([c1ccfc57](https://github.com/yayitazale/eink-hub/commit/c1ccfc579ad24ae3d8ee583c91402e7b415eba6b))

### Documentation

- Update for 0.9.0 and refresh screenshots ([1820b3ec](https://github.com/yayitazale/eink-hub/commit/1820b3ecff3edfe4acf3e0bb84d6bdb249d18878))
- Use the Schedules list for the schedule screenshot ([7cf04cfe](https://github.com/yayitazale/eink-hub/commit/7cf04cfe86e07bae3bf99e67a9d2d9a30df43745))
- Check the docs are up to date before cutting a release ([f30a8e5f](https://github.com/yayitazale/eink-hub/commit/f30a8e5faf67f543d6883ed06211f2105b9baa99))
- AI pictures and weather on the front pages, for 0.10.0 ([44cf43a1](https://github.com/yayitazale/eink-hub/commit/44cf43a13deec8fe05949c75fc9c4e59b8a99b00))

## [0.9.0] - 2026-11-27

### Added

- **web**: UI polish across Canvas, schedules, library and settings ([73c9061c](https://github.com/yayitazale/eink-hub/commit/73c9061cad38a6a4af3f4bbb8ca68817fe17ce9b))

## [0.8.1] - 2026-11-26

### Fixed

- **schedule**: Don't reschedule the change an early wake is serving ([e467a173](https://github.com/yayitazale/eink-hub/commit/e467a173d7c54f7cb6477cf92436d909c87e97e1))

## [0.8.0] - 2026-11-26

### Added

- Colours and opacity of the date label, per Canvas ([6c9cf0f1](https://github.com/yayitazale/eink-hub/commit/6c9cf0f14d5ea8064042f93b1dcbf1f08fc8ea4d))
- **immich**: Show the photo's location in the caption ([e804173e](https://github.com/yayitazale/eink-hub/commit/e804173e5423641488f495b0e10837c7e72e1d92)) by [@Startrail82](https://github.com/Startrail82)
- **web**: Pick the home country from the countries in the Immich library ([dd65a81d](https://github.com/yayitazale/eink-hub/commit/dd65a81d4b851dd86a676be5eaa505c68e08186e))
- **web**: Location as a checkbox like the date, home country as a nested option ([0769484b](https://github.com/yayitazale/eink-hub/commit/0769484b38b4f57977c12694a6161dbc08c7891f))
- **web**: "Label on the photo" with Date and Place chips ([47545702](https://github.com/yayitazale/eink-hub/commit/475457024c1a487b7e6a587ba7cbfcb6826d9bcf))
- Place for photos uploaded to the hub, without Immich ([ab1cd710](https://github.com/yayitazale/eink-hub/commit/ab1cd7107685ea380652db3b290355101497516a))
- Home country picker always lists every country ([df2e7d3d](https://github.com/yayitazale/eink-hub/commit/df2e7d3decde5e725f3bb0febc6fdb3a7e49bb0e))
- **web**: Search box and local names in the home country picker ([fc91c858](https://github.com/yayitazale/eink-hub/commit/fc91c858f83801eab5c0dd317056a35195ba17a2))
- **release**: Credit outside contributors in the changelog ([4fbf9475](https://github.com/yayitazale/eink-hub/commit/4fbf9475e3d4e1e58b133b5054ca1e836f111451))
- Automatic colours for the date label ([67317f61](https://github.com/yayitazale/eink-hub/commit/67317f610b50e38af0867ca08db1be506fd8397b))
- **library**: Rename a collection by clicking its name ([5140c7d7](https://github.com/yayitazale/eink-hub/commit/5140c7d714d4bade60642ed89426fd19e517d76c))
- **schedules**: Allow several schedules per Canvas ([c52ef6f8](https://github.com/yayitazale/eink-hub/commit/c52ef6f8d0dc6739c93a5852dc62dd64eb2d4824)) by [@Startrail82](https://github.com/Startrail82)
- **schedules**: List schedules per Canvas and show a week overview ([1e4ddac6](https://github.com/yayitazale/eink-hub/commit/1e4ddac67fa71223f01a5361d8c2b954ecaba137)) by [@Startrail82](https://github.com/Startrail82)
- **schedules**: Name the Canvas of each change in the Schedule week view ([f600a566](https://github.com/yayitazale/eink-hub/commit/f600a566f978b321f3320afbeb3c25a58b5cdcce))
- **schedules**: A smaller week view inside a Canvas ([b581c839](https://github.com/yayitazale/eink-hub/commit/b581c839b780b54fcca43f67801ea4358601ae90))
- **schedules**: Canvas on the right of each change, columns aligned ([7e9a3ae7](https://github.com/yayitazale/eink-hub/commit/7e9a3ae733af1f36b82a09738523af9d43aa8075))
- **schedules**: Collection covers instead of coloured dots in the week view ([7caaba14](https://github.com/yayitazale/eink-hub/commit/7caaba146236e3c4fc653a3a475279bb3752a420))
- **schedules**: Warn about close or clashing schedules in the form ([72686708](https://github.com/yayitazale/eink-hub/commit/7268670822fc1b13d56f3e04da4d0437fe270997))
- **schedules**: One 12-hour limit for both battery warnings ([6af52b89](https://github.com/yayitazale/eink-hub/commit/6af52b896a0f6b2f4fa906f955ce0c89f68995c4))
- **location**: Hub and per-Canvas location ([4a7df904](https://github.com/yayitazale/eink-hub/commit/4a7df9042395f1ae014ae173ba5aabcd4b31997d))
- **location**: Show the Canvas location before the device settings ([4ba8db2b](https://github.com/yayitazale/eink-hub/commit/4ba8db2bf1099868dab42eb8e022d08b4341d30e))
- **schedules**: Only pick pictures that suit the Canvas ([87894fb1](https://github.com/yayitazale/eink-hub/commit/87894fb1ce1053bf8b4cd3ce1d640ec69c84df32))

### Fixed

- **web**: Show the whole content and next change on the Canvas cards ([9db275db](https://github.com/yayitazale/eink-hub/commit/9db275dbeb87f4dda979ebb1890b5a0df8ef6c24))
- **immich**: Keep long location captions inside the label, don't cache unknown places ([fa70a9d7](https://github.com/yayitazale/eink-hub/commit/fa70a9d7f3b6e897521d9430ce0659d5be98dd9c))
- **web**: Keep chip labels still when the tick appears ([284d95fc](https://github.com/yayitazale/eink-hub/commit/284d95fc62333db1abc3cc23f12472e5a4b62405))
- **web**: Set the page language before the app loads ([3c2778df](https://github.com/yayitazale/eink-hub/commit/3c2778df9a80f07b2ae08aacafb5f9494dfa0ab7)) by [@Startrail82](https://github.com/Startrail82)
- **web**: Early html lang uses the same mapping as the app ([06393f16](https://github.com/yayitazale/eink-hub/commit/06393f1614cd72e491b262fd2581d4b3da30c3e2))
- Pill opacity, render hash and Basque sample date ([ef5b32a5](https://github.com/yayitazale/eink-hub/commit/ef5b32a5a791df10412c0cd36797c052d0457c5c))
- Date label wording, form sync and a steadier colour test ([500f77b3](https://github.com/yayitazale/eink-hub/commit/500f77b31e4affb0a92e99e0926526b6c2a085da))
- **server**: Country names without a trailing \r on Windows checkouts ([85644a3b](https://github.com/yayitazale/eink-hub/commit/85644a3b5812a837145606ab86101d8fffc252b8))
- **schedules**: Serve the most recently due schedule when several are overdue ([bad52321](https://github.com/yayitazale/eink-hub/commit/bad52321e112c16cd013e957916a2800fbe7c7f0))
- **schedules**: Fixes from review of several schedules per Canvas ([90857062](https://github.com/yayitazale/eink-hub/commit/9085706214b08d6393ebff87fdbac9441ecb94ca))
- **schedules**: Keep the week overview inside narrow screens ([035c22ea](https://github.com/yayitazale/eink-hub/commit/035c22ea2c03d96c96b4b3058a0a05d659ad43df))
- **schedules**: Keep the orientation option when a client leaves it out ([d74a953c](https://github.com/yayitazale/eink-hub/commit/d74a953c6357348c06b1c9849510f6d127761cc6))
- **web**: Orientation option next to the fit, with the same heading style ([fa6d799b](https://github.com/yayitazale/eink-hub/commit/fa6d799bf68c60e5028c3960750876abf0c240c4))
- **immich**: Fill in the size of photos imported by bare id ([4a0fc70c](https://github.com/yayitazale/eink-hub/commit/4a0fc70ce6706643c36b35084e5fe0154a79aebb))
- **release**: Don't credit the claude account in the changelog ([84400077](https://github.com/yayitazale/eink-hub/commit/84400077389e407218137729498c39be5aa96db4))

### Documentation

- Contributor credits in the changelog and the commit message check ([a80368fc](https://github.com/yayitazale/eink-hub/commit/a80368fcdd6802f5dee730a76572e2a9e366d69a))
- Document the photo label in Send and renaming collections ([f435c1a4](https://github.com/yayitazale/eink-hub/commit/f435c1a41197f654c2e84a1bbf3bea226fee891b))
- **api**: Document every management endpoint ([f8be3cc9](https://github.com/yayitazale/eink-hub/commit/f8be3cc94bddacca41c3a6e8fd19363bd20d7a8d))

### Maintenance

- Reject pull request commits that aren't Conventional Commits ([ecd04f7e](https://github.com/yayitazale/eink-hub/commit/ecd04f7edfd7a4e7ca504cc3d5bd3851f712e1ab))
- Merge main into feat/photo-location ([fdd380be](https://github.com/yayitazale/eink-hub/commit/fdd380be7749088a3094dc9b4f66ba7af88143e6))
- Run the commit check script from the pull request's base ([0a28d5eb](https://github.com/yayitazale/eink-hub/commit/0a28d5eb5505debae43c2cfd9066efad31507d7b))
- Merge main into fix/html-lang ([7dc9183d](https://github.com/yayitazale/eink-hub/commit/7dc9183de62bcf14a767b7feddc6829c2a89c62b))
- Merge main into fix/canvas-card-wrap ([8f5e7b31](https://github.com/yayitazale/eink-hub/commit/8f5e7b3174e232e326c9642ee4b414a7ea000ed9))
- Merge main into feat/pill-colors ([7b1ea971](https://github.com/yayitazale/eink-hub/commit/7b1ea9717155f17e08fed78c442d859faa2b1393))
- Merge main into feat/multiple-schedules ([f249dbb3](https://github.com/yayitazale/eink-hub/commit/f249dbb344abecb8a57aa9c36f10818bcdeb4682))
- **location**: Start the hub location work ([eb2733dc](https://github.com/yayitazale/eink-hub/commit/eb2733dc84572e05054b3b97131736a171140a10))
- **geo**: Add population and region to the offline place list ([d30822b0](https://github.com/yayitazale/eink-hub/commit/d30822b0f515bd089fe1efea7b36a679dee26443))
- Merge main into feat/match-orientation ([b085dcb3](https://github.com/yayitazale/eink-hub/commit/b085dcb39d4924f54ea98cc393e8f79885f3a646))

### New contributors

- [@Startrail82](https://github.com/Startrail82) made their first contribution

## [0.7.0] - 2026-10-31

### Added

- User accounts with admin and member roles, invite links and passkey sign-in ([bdc610ac](https://github.com/yayitazale/eink-hub/commit/bdc610ac0332db9e12bb6d2cdbee49bfaa42ffcd))
- **web**: Capitalized role names with an icon in the role pickers ([5630dca5](https://github.com/yayitazale/eink-hub/commit/5630dca59715be87053fa7279305eef75547dd59))

### Fixed

- Deliver the queued photo as soon as the Canvas is found awake; history refreshes with the frame ([3b5ad129](https://github.com/yayitazale/eink-hub/commit/3b5ad12949b6c7ba6f57682cbf675d7c46cb6559))

## [0.6.0] - 2026-10-23

### Added

- Wake with the phone from a bottom sheet; Bluetooth settings show the server's status ([64af84b0](https://github.com/yayitazale/eink-hub/commit/64af84b01e07851aa9f39c7119a6133ee98be470))

## [0.5.1] - 2026-10-22

### Fixed

- Update check reads the docs' versions.json, every 2 h, only when the hub is opened ([bfa1d8ab](https://github.com/yayitazale/eink-hub/commit/bfa1d8ab01bf30641e0ab76031d42f667211fcb8))

### Maintenance

- Release notes carry the version's CHANGELOG section ([a8c7a4bd](https://github.com/yayitazale/eink-hub/commit/a8c7a4bde6b1d6315ee9ca2d2e7d14a5c621d2b7))

## [0.5.0] - 2026-10-22

### Added

- **web**: Our own Material You dropdowns and time picker instead of the native ones ([97f900bd](https://github.com/yayitazale/eink-hub/commit/97f900bdde443c083d455b9e1bb7c1b5046d8087))
- **web**: Firmware always shown on the Canvas page, under the model ([08c3464d](https://github.com/yayitazale/eink-hub/commit/08c3464d18399dd61c8f4bb4723ccb4fa58dc7e2))
- **web**: The same eight fields on every Canvas page ([3cc15964](https://github.com/yayitazale/eink-hub/commit/3cc15964d59ea191549ff25bbe62536b3bc3f297))
- DIY frames report their Wi-Fi, address and free storage ([c6f833f6](https://github.com/yayitazale/eink-hub/commit/c6f833f6ef38354f6ae80be8790ac50343dcd7a2))
- **web**: "Wakes up" and "Pending" say what actually happens ([43d6ee03](https://github.com/yayitazale/eink-hub/commit/43d6ee039143ac696fa68cdb5cfa6cf0e369e489))

### Fixed

- **web**: Page action buttons always under the subtitle on phones ([7aa3347e](https://github.com/yayitazale/eink-hub/commit/7aa3347e2b2967acedc552384189f43723d8b0b2))
- **server**: Welcome picture with the same sizes in both orientations, even margins ([617f17a7](https://github.com/yayitazale/eink-hub/commit/617f17a787c0f5f293233457b12086a30a8a28a9))

## [0.4.0] - 2026-10-22

### Added

- Ask for the orientation when adding a Canvas; landscape welcome picture ([94c043b3](https://github.com/yayitazale/eink-hub/commit/94c043b3d2397def070a79fc45726dcf09c86fb0))
- **web**: "Show the photo's date" when sending from the library ([c9a7bbfc](https://github.com/yayitazale/eink-hub/commit/c9a7bbfc652d16dce35cf865ab0dbc6a4159c202))
- **web**: Roomier schedule cards and swipe-down-to-close sheets on phones ([04a6b432](https://github.com/yayitazale/eink-hub/commit/04a6b432a099018e418b29704ef66809e577ecb4))
- **web**: Schedule cards open the editor on click, with the Canvas cards' hover ([94a7aa8d](https://github.com/yayitazale/eink-hub/commit/94a7aa8d7de9fd627c6f4df2f1249801d03fa281))
- **web**: Push/Pull chip on schedule cards with its own icon and colour ([f281849f](https://github.com/yayitazale/eink-hub/commit/f281849ff1b11ea4fa830233cf1dfd431241dfdf))
- **web**: In-app confirmation dialogs instead of the browser's confirm() ([637b4229](https://github.com/yayitazale/eink-hub/commit/637b4229faa9b8991838030917dd716f7bd613ab))
- Create, pause and remove schedules from the Schedule page; empty editor for a new one ([52ce8e19](https://github.com/yayitazale/eink-hub/commit/52ce8e19ac000f3ef41fa93531ab83e60eaf3286))
- **web**: Schedule page lists only existing schedules; create picks the Canvas ([749b8acd](https://github.com/yayitazale/eink-hub/commit/749b8acd50c1ba0563fcac6236496b86a2081462))
- **web**: Next change row and soonest-first order on schedule cards ([09313fdf](https://github.com/yayitazale/eink-hub/commit/09313fdf3caaf5d83520bdb8ba230d9dc5905532))
- **web**: Paused schedules grouped at the end and visibly dimmed ([7f1d780a](https://github.com/yayitazale/eink-hub/commit/7f1d780ad8f151f2b50d7d21bbc11c2001744d21))
- Docs and repo links next to the version; update check with a notice ([2e71f570](https://github.com/yayitazale/eink-hub/commit/2e71f5706065cf435e4de49d84c4bca82dfa4d85))

### Fixed

- **web**: Phone schedule buttons stay bottom-right when paused; icon on the Paused chip ([aaa874f8](https://github.com/yayitazale/eink-hub/commit/aaa874f8a86ae90351ae4ab7ff3fe50383017f25))
- **web**: Schedule cards say when a change is pending instead of hiding it ([0b4f8db1](https://github.com/yayitazale/eink-hub/commit/0b4f8db11846186b5500c2c654fa110303dd705b))

### Documentation

- Add UI screenshots to the README and docs home ([187d47dc](https://github.com/yayitazale/eink-hub/commit/187d47dc12dcc7c961896d7783608928e779c3e4))
- Drop the phone screenshot ([b6952573](https://github.com/yayitazale/eink-hub/commit/b6952573f2dd065de253d7285b33ac3d2b00d485))
- Add the Canvas detail screenshot ([ea053743](https://github.com/yayitazale/eink-hub/commit/ea053743df2cec8fe0c5507b70a3259deac5b379))
- Click a screenshot to see it full size ([cec9f3c6](https://github.com/yayitazale/eink-hub/commit/cec9f3c60f49c639c813071cfca7b79468b56a69))

## [0.3.5] - 2026-10-18

### Maintenance

- Move the project to GitHub ([8c7762e3](https://github.com/yayitazale/eink-hub/commit/8c7762e3cb960e1764b6dd3d0422b806e18f5768))

## [0.3.4] - 2026-10-09

### Documentation

- Drop unreleased main from the version switcher ([a2874bda](https://gitlab.com/yayitazale/eink-hub/-/commit/a2874bda9be1df7be6d2abd938e6d873a93b0592))

### Maintenance

- Publish images only for releases ([f8afd796](https://gitlab.com/yayitazale/eink-hub/-/commit/f8afd796fb3c786a39a23b6448f6149097e37de1))

## [0.3.3] - 2026-10-09

### Added

- **web**: Show Canvas free space as a share of the card ([4e72e7c6](https://gitlab.com/yayitazale/eink-hub/-/commit/4e72e7c6a8bf26cf19f0255ea16476e1d4a0d3ee))

### Fixed

- **bloomin8**: Trim the hub gallery before uploading ([ad5c16f1](https://gitlab.com/yayitazale/eink-hub/-/commit/ad5c16f17e546bfebf99023f839b98ce8e532361))
- **bloomin8**: Show a Canvas as asleep once max_idle has passed ([5953df58](https://gitlab.com/yayitazale/eink-hub/-/commit/5953df581717069195e39fdfb90daaff8b10a571))
- **server**: Log unhandled errors to hub.log before exiting ([aacae127](https://gitlab.com/yayitazale/eink-hub/-/commit/aacae1273c0d2c0bb575ffa212b49d6473ed48fe))

## [0.3.2] - 2026-10-07

### Documentation

- **unraid**: Explain Bluetooth wake needs BlueZ ([97509226](https://gitlab.com/yayitazale/eink-hub/-/commit/975092264bf59c0d84126de8df03affcf82b6c93))

## [0.3.1] - 2026-10-07

### Fixed

- **immich**: Document every API key permission the hub needs ([a789d750](https://gitlab.com/yayitazale/eink-hub/-/commit/a789d750b63df57c2220fef7fc6a4bd4895ae55b))

### Maintenance

- Generic time zone and Unraid template docs ([b8052d3d](https://gitlab.com/yayitazale/eink-hub/-/commit/b8052d3dcc7c3ac99812750160c450d9ad3198c3))

## [0.3.0] - 2026-10-07

### Added

- Detect the Tailscale Serve address and keep tailnet hosts out of LOCAL_URL ([d1790ba1](https://gitlab.com/yayitazale/eink-hub/-/commit/d1790ba1653d113ccd10d8e4850c6f18dd0a0353))
- **unraid**: Community Applications template with Tailscale preset ([64d55431](https://gitlab.com/yayitazale/eink-hub/-/commit/64d554313c53386a9f7c776375f9481f812e60a1))
- **unraid**: Link the forum support thread ([3be80075](https://gitlab.com/yayitazale/eink-hub/-/commit/3be800758aa9907784398cec0cf5ad8f664a6ed8))

### Documentation

- Unraid install and Tailscale guide ([568cd2f0](https://gitlab.com/yayitazale/eink-hub/-/commit/568cd2f06f9b215e01bf45f0121324e8ad1fa767))

### Maintenance

- **unraid**: Move the template to the unraid-templates repo ([d24d0417](https://gitlab.com/yayitazale/eink-hub/-/commit/d24d0417cd02209cd17b76badf6cceaa18bfd56f))

## [0.2.0] - 2026-10-07

### Added

- Wake frames over Bluetooth from the hub or the phone ([4f93a7aa](https://gitlab.com/yayitazale/eink-hub/-/commit/4f93a7aac8ad75ea521bef32fc811254bf00926c))
- Next triggers the Canvas schedule and toasts say what happened ([8f10b979](https://gitlab.com/yayitazale/eink-hub/-/commit/8f10b9795350085476506af229366d2ad1b1df08))
- Server logs page, per-Canvas log download and tabbed Settings ([6b44ca1c](https://gitlab.com/yayitazale/eink-hub/-/commit/6b44ca1c942494f15ce8a1a24b08024e8fbfe024))
- **web**: Same fit options and hints for a Canvas default as when sending a photo ([9e607fc3](https://gitlab.com/yayitazale/eink-hub/-/commit/9e607fc39959324490cfc04ddffd19b6faee5afe))
- Optional per-Canvas statistics ([19841a11](https://gitlab.com/yayitazale/eink-hub/-/commit/19841a112ffe835fe6fa36ee7264538581dbfce8))
- Default language is English ([883a85a8](https://gitlab.com/yayitazale/eink-hub/-/commit/883a85a8ae7215016ba4cdec4a2587bbf20f42b3))
- **server**: Frame drivers for SwitchBot, Open Frame (DIY) and TRMNL ([35610c55](https://gitlab.com/yayitazale/eink-hub/-/commit/35610c558381b7893543ebe19cd0e78946fffc39))
- **web**: Add SwitchBot, TRMNL and DIY frames from the UI ([a321af54](https://gitlab.com/yayitazale/eink-hub/-/commit/a321af549e35def010f785825c0571a82447c41c))
- Frame type chip, and a public address just for cloud frames ([2e76462e](https://gitlab.com/yayitazale/eink-hub/-/commit/2e76462e32f41839240f362f2f567302bcca00c9))
- **docker**: Bridge networking by default, host networking for mDNS optional ([33e32ca6](https://gitlab.com/yayitazale/eink-hub/-/commit/33e32ca6b80ca0238eb3818cf14bf682b19acf2b))
- **i18n**: 14 more languages, plural rules and a parity test ([5b9bd867](https://gitlab.com/yayitazale/eink-hub/-/commit/5b9bd86734113e5319879f84f301e4b3f9686f29))
- Frame size from the model and per-canvas frame look ([40670ccc](https://gitlab.com/yayitazale/eink-hub/-/commit/40670ccc6f56119929927d5696edde10adefd17d))

### Fixed

- **docker**: Apply Debian security updates and drop npm from the runtime image ([802e0f8f](https://gitlab.com/yayitazale/eink-hub/-/commit/802e0f8f3819eb766b044b7dd7d06b2f56c6ff50))
- **web**: Narrower send dialog when not cropping ([efe3ceee](https://gitlab.com/yayitazale/eink-hub/-/commit/efe3ceee190a219269f8bc83c68a0c2f904c4e02))
- **web**: "Show on a Canvas" dialog no longer clips long translations ([09b48eff](https://gitlab.com/yayitazale/eink-hub/-/commit/09b48effc83ab63e6e1e87ab543d9562acb5d45c))
- **docs**: Build the site for the Pages unique domain ([7bb1e81e](https://gitlab.com/yayitazale/eink-hub/-/commit/7bb1e81e3b776a5adc115e1b8f88edd45b347727))
- **release**: Don't repeat the changelog header on each release ([cb8cd4b7](https://gitlab.com/yayitazale/eink-hub/-/commit/cb8cd4b7dfa3e0073f8ae7fc084606e09bc35a9a))

### Documentation

- Refer to UI actions by their English labels ([1331ad0b](https://gitlab.com/yayitazale/eink-hub/-/commit/1331ad0b1975ae9e3888d71d58de4e4515eb0f24))
- Add logo next to the README title ([c97d05ee](https://gitlab.com/yayitazale/eink-hub/-/commit/c97d05ee113f6b4066bf6ceb6f0db9144877d5ac))
- Project website on GitLab Pages, Open Frame spec and DIY examples ([8b7a3e50](https://gitlab.com/yayitazale/eink-hub/-/commit/8b7a3e508b5b3da066f6fbe1b81812f4d743fe3c))
- Versioned website, local/cloud matrix, exposure guide, shorter README ([611a7430](https://gitlab.com/yayitazale/eink-hub/-/commit/611a74304215185e36bb201bafe6a5ac977287d4))
- Not-tested badges, trademarks and new third-party components ([72145eb7](https://gitlab.com/yayitazale/eink-hub/-/commit/72145eb7d5682f4f800ed95beb78d6dcdc72700d))
- How to add a language and which ones are machine-translated ([f8cf9c63](https://gitlab.com/yayitazale/eink-hub/-/commit/f8cf9c635253f24d2997fdba85cba0b86b686a8a))
- Move docs/ into docs-site ([7ffa36df](https://gitlab.com/yayitazale/eink-hub/-/commit/7ffa36df44be436a25ec82f3cc3055fb13180339))

## [0.1.0] - 2026-10-06

First numbered version: summarises the state of the project before releases
and Conventional Commits were adopted.

### Added

- Self-hosted hub for BLOOMIN8 E-Ink Canvas frames: a single Docker container
  (Node + SQLite) with a web UI in English, Spanish and Basque, light and dark theme,
  installable as a PWA.
- Frame discovery over mDNS and subnet scan, or adding frames by IP.
- Sending photos with an exact preview: smart auto-crop, manual crop, fit with
  border or blurred background.
- Collections: manual uploads, or dynamic ones synced from Immich (album,
  people, favorites, smart CLIP search, "on this day" memories).
- Per-frame rotation with interval, order (random, sequential, newest) and
  active hours.
- Push delivery and Schedule Pull delivery, with photos queued for frames that
  are asleep.
- Management of on-device galleries and playlists, device settings and
  sleep/reboot/clear actions.
- Built-in Test Canvas to try everything without hardware.
- Admin login, and the version shown in the UI and returned by `/api/health`.
