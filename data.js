/* RepoDigest starter catalog and default live feed. */
(function (root) {
  'use strict';

  function repo(name, tier, date, background, problem_solved, install_ease, install_note, judgement, source_video_url, default_branch) {
    var base = 'https://github.com/' + name;
    var branch = default_branch || 'main';
    return {
      id: name.toLowerCase() + '-' + date,
      name: name,
      tier: tier,
      date: date,
      background: background,
      problem_solved: problem_solved,
      install_ease: install_ease,
      install_note: install_note,
      judgement: judgement,
      github_url: base,
      readme_url: base + '#readme',
      download_url: base + '/releases/latest',
      zip_url: base + '/archive/refs/heads/' + branch + '.zip',
      source_video_url: source_video_url || ''
    };
  }

  var TODAY = '2026-12-11';
  var EARLIER = '2026-12-09';
  var OLDER = '2026-12-04';

  root.REPODIGEST_SEED = {
    version: 6,
    liveFeedUrl: 'https://raw.githubusercontent.com/shodadio/reposcout/main/feed/latest.json',
    theme: 'light',
    lastSyncedAt: null,
    ui: { roundupsOpen: true },
    digests: [
      { date: TODAY, title: 'Daily GitHub Repo Roundup' },
      { date: EARLIER, title: 'Daily GitHub Repo Roundup' },
      { date: OLDER, title: 'Daily GitHub Repo Roundup' }
    ],
    videos: [
      {
        date: TODAY,
        title: "I Tested 10 HOT GitHub Repositories for December. Here's What's Hiding Inside!",
        channel: '@EdvardGrishin',
        url: 'https://www.youtube.com/watch?v=WrT0Z-rEKPQ'
      },
      {
        date: EARLIER,
        title: 'Top 10 AI GitHub Repos Blowing Up Right Now (Dec 9)',
        channel: '@AINews-GitHubHuggingFace',
        url: 'https://www.youtube.com/watch?v=GZ7wSh0aVRo'
      },
      {
        date: OLDER,
        title: "I can't believe these AI tools are FREE & LOCAL #1",
        channel: '@mickmumpitz',
        url: 'https://www.youtube.com/watch?v=VQX7zeW2gVU'
      }
    ],
    repos: [
      repo(
        'excalidraw/excalidraw',
        'try-today',
        TODAY,
        'A virtual whiteboard for sketching hand-drawn diagrams, wireframes, and quick visuals in the browser or desktop app.',
        'Explaining a messy idea in words when a five-minute sketch would do, without opening a heavy design tool.',
        'Easy',
        'Use it in the browser, or download the macOS app and drag it into Applications.',
        'Try it today. Open a blank board before your next meeting and sketch the idea instead of writing another long message.'
      ),
      repo(
        'localsend/localsend',
        'try-today',
        TODAY,
        'An open-source, cross-platform file transfer app that sends photos, documents, and links over your local network.',
        'Moving a file between a Mac, phone, and tablet without emailing it to yourself or relying on a cloud drive.',
        'Easy',
        'Download the macOS build, open it, and allow local network access when macOS asks.',
        'Try it today. It removes the small daily annoyance of AirDrop not working across devices, with no account to create.'
      ),
      repo(
        'Stirling-Tools/Stirling-PDF',
        'try-today',
        TODAY,
        'A locally hosted PDF toolbox with around 50 tools for merging, splitting, compressing, converting, signing, and OCR.',
        'Sending private documents to ad-filled online converters just to merge two PDFs or shrink a scan.',
        'Moderate',
        'Run it with Docker, or use the desktop installer if you prefer not to touch a terminal.',
        'Worth the setup if PDFs are a weekly chore. Keep it local and you can stop trusting random converter sites with your documents.'
      ),
      repo(
        'immich-app/immich',
        'wait-for-tinkering',
        TODAY,
        'A self-hosted photo and video library with mobile auto-backup, face search, albums, and a polished web interface.',
        'Paying for more cloud storage and letting someone else host every photo you take.',
        'Moderate',
        'Needs Docker Compose and a machine that stays on; setup takes an afternoon.',
        'Save it for a quiet weekend, and only if you want to own your photo library. It is excellent, but it is still a server you have to feed.'
      ),
      repo(
        'n8n-io/n8n',
        'wait-for-tinkering',
        TODAY,
        'A visual workflow automation tool that connects apps, AI models, and APIs on a canvas.',
        'Repeating the same small steps between apps, such as copying form replies into a spreadsheet or a notes app.',
        'Moderate',
        'Run it with Docker or npm, or start on n8n Cloud if you would rather not host it.',
        'Wait for tinkering. Automate one weekly chore that genuinely annoys you. If that works, you will know where to spend the next afternoon.'
      ),
      repo(
        'karakeep-app/karakeep',
        'wait-for-tinkering',
        TODAY,
        'A self-hosted bookmark and read-later app that saves links, notes, and images, then tags them automatically with AI.',
        'Bookmarks that disappear into a browser folder and never get read again.',
        'Moderate',
        'Runs with Docker Compose; automatic tagging needs an AI provider key.',
        'A good project for a slow afternoon if you save things constantly. Start with plain bookmarks and add AI tagging only when you miss it.'
      ),
      repo(
        'microsoft/markitdown',
        'intellectually-interesting',
        TODAY,
        'A Python utility from Microsoft that converts PDFs, Word files, spreadsheets, images, and web pages into Markdown for AI workflows.',
        'Getting text out of awkward documents before feeding it to an AI assistant or a search tool.',
        'Hard',
        'Needs Python and a terminal install; there is no point-and-click macOS app.',
        'Intellectually interesting if you feed documents to AI for a living. For a knowledge worker, the conversion button inside your chat tool already covers most of the job.'
      ),
      repo(
        'deepseek-ai/DeepSeek-R1',
        'intellectually-interesting',
        TODAY,
        'A family of open reasoning models from DeepSeek, released with technical details and smaller distilled versions for local use.',
        'Showing that strong step-by-step reasoning does not have to stay locked inside closed models.',
        'Hard',
        'Full weights are large; the useful route for most people is a distilled version through a tool like Ollama.',
        'Worth knowing as a marker of where open AI is heading. Running it on your own machine is a hobby for people with spare GPUs, not a desk upgrade.',
        'https://www.youtube.com/watch?v=o0Fc5_zHvzo'
      ),
      repo(
        'All-Hands-AI/OpenHands',
        'impractical',
        TODAY,
        'A platform for AI agents that can write code, run commands, browse the web, and work through software tasks in a sandbox.',
        'Exploring how far an autonomous coding agent can go when it has a real computer to use.',
        'Hard',
        'Needs Docker and model API keys; expect to debug the environment before the agent does anything useful.',
        'Impractical for a non-developer\u2019s daily desk. Follow it as a signal about autonomous work, but do not install it expecting a personal assistant.'
      ),
      repo(
        'Significant-Gravitas/AutoGPT',
        'impractical',
        TODAY,
        'One of the projects that started the autonomous-agent wave: build, deploy, and run agents that chain tools together to reach a goal.',
        'Turning a goal into a sequence of tool calls, mostly to see where autonomous agents still fail.',
        'Hard',
        'Needs a development environment, API keys, and patience with fast-moving setup steps.',
        'Fascinating as a history lesson and a lab demo. Your actual daily tasks are better served by one small script or a tool with a clear button.'
      ),
      repo(
        'marktext/marktext',
        'try-today',
        EARLIER,
        'A focused Markdown editor for macOS, Windows, and Linux with live preview, themes, and a clean writing view.',
        'Taking notes in Markdown without watching raw syntax all day or opening a full development editor.',
        'Easy',
        'Download the macOS build, open the disk image, and drag the app into Applications.',
        'Try it today if plain text notes are part of your routine. It stays out of the way, which is the highest praise for a writing app.'
      ),
      repo(
        'browser-use/browser-use',
        'intellectually-interesting',
        EARLIER,
        'An open-source Python library that lets AI agents control a real browser: clicking, typing, scrolling, and reading pages.',
        'Automating web tasks that have no API, such as gathering information across several sites.',
        'Hard',
        'Requires Python, a browser driver, and model API keys; small changes to a site can break a task.',
        'Intellectually interesting as browser agents mature. For your own desk, watch the demos and skip the setup until the reliability catches up.'
      ),
      repo(
        'yt-dlp/yt-dlp',
        'try-today',
        OLDER,
        'A command-line video downloader with support for YouTube and many other sites, including playlists and subtitles.',
        'Keeping a copy of a talk or tutorial for a flight, or pulling a transcript without a sketchy download site.',
        'Moderate',
        'Install with Homebrew, then run it from Terminal; it is not a point-and-click app.',
        'Try it if you already keep a terminal handy for small jobs. Respect creators and site terms, and use it for personal offline viewing.'
      ),
      repo(
        'penpot/penpot',
        'wait-for-tinkering',
        OLDER,
        'An open-source design and prototyping platform for product teams that runs in the browser.',
        'Designing interfaces and diagrams without locking the files into a paid proprietary tool.',
        'Moderate',
        'Use the hosted service or self-host with Docker; self-hosting is more involved than a single app.',
        'Wait for tinkering if you like shaping ideas visually. For a solo knowledge worker, a whiteboard or presentation tool likely covers the same ground with less setup.'
      )
    ]
  };
})(typeof self !== 'undefined' ? self : this);
