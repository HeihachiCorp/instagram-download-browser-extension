# Instagram Download Browser Extension

This is a personal Firefox-only fork of [TheKonka/instagram-download-browser-extension](https://github.com/TheKonka/instagram-download-browser-extension) (MIT, copyright konka). It targets Firefox 128 or later, including Firefox for Android, and is not published to any store.

![image](https://github.com/TheKonka/instagram-download-browser-extension/assets/22173084/3ee34a30-5747-4a98-a129-bf030182f1d8)
![image](https://github.com/TheKonka/instagram-download-browser-extension/assets/22173084/f6988f38-46fc-4c9c-a37e-35a25e71dbe4)

> You must open this setting manually on firefox.

> If you feel slow after a while of installation, try to reinstall the extension.

> If you encounter any issues, please try the latest version first to see if it resolves the problem.

> There are some issues I can't reproduce on my end. It might be because different users are seeing different versions
> of the webpage, or for some other reason. I can't resolve this on my own for now.

> I’m quite busy with work, so I won’t be spending much time on maintenance.

### Screenshot

![283711](https://github.com/TheKonka/instagram-download-browser-extension/assets/22173084/98b823d7-c873-4290-a230-949e8d6f3b6f)
![283710](https://github.com/TheKonka/instagram-download-browser-extension/assets/22173084/ec1d017e-7a39-49fd-bda9-d988b1cd045b)

### Core Dependencies

- [dayjs](https://github.com/iamkun/dayjs/) ([MIT License](https://github.com/iamkun/dayjs/blob/dev/LICENSE))
- [Preact](https://github.com/preactjs/preact) (Used via
  preact/compat, [MIT License](https://github.com/preactjs/preact/blob/master/LICENSE))
- [zip.js](https://github.com/gildas-lormeau/zip.js)
  ([BSD-3-Clause License](https://github.com/gildas-lormeau/zip.js/blob/master/LICENSE))

### Development

This project uses [pnpm](https://pnpm.io/) and [esbuild](https://esbuild.github.io/) for development.

1. Install dependencies:
   ```bash
   pnpm install
   ```

2. Build (one-shot, output in `dist/firefox`):
   ```bash
   pnpm run build:ff
   ```

   Use `pnpm run build:ff:watch` to rebuild on change.

### Thanks

[Instagram_Download_Button](https://github.com/y252328/Instagram_Download_Button)

### Licensing

The source code is licensed under MIT. License is available [here](/LICENSE).

### Sponsor

https://qaq.dad/sponsor