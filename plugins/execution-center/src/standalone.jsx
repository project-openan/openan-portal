// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
import './standalone.css';
import { createRoot } from 'react-dom/client';
import { MockPortal } from '@openan/portal-sdk/standalone';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import ExecutionCenter from './index.jsx';
import en from './locales/en.json';
import zh from './locales/zh.json';

const i18n = createInstance();
await i18n.init({
    lng: navigator.language,
    fallbackLng: 'en',
    supportedLngs: ['en', 'zh'],
    load: 'languageOnly',
    defaultNS: 'execution-center',
    resources: { en: { 'execution-center': en }, zh: { 'execution-center': zh } },
    interpolation: { escapeValue: false },
});

createRoot(document.getElementById('root')).render(
    <MockPortal>
        <I18nextProvider i18n={i18n}>
            <ExecutionCenter />
        </I18nextProvider>
    </MockPortal>
);
