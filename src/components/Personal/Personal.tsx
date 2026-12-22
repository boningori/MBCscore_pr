// パーソナル（保護者が自分の子どもだけを記録する区画）の入口。
//
// 画面の中の切り替え（home / children / record / import）はローカルstateで持つ。
// 端末の戻る操作はサブビューのときだけ useBackHandler で1段戻す。

import { useState, useCallback } from 'react';
import { loadMyTeams } from '../../utils/teamStorage';
import {
    loadPersonalData,
    savePersonalData,
    type PersonalData,
} from '../../utils/personalStorage';
import { refreshCardKeys } from '../../utils/personalImport';
import { useBackHandler } from '../../hooks/useBackHandler';
import { ChildManager } from './ChildManager';
import { PersonalRecorder } from './PersonalRecorder';
import { PersonalImport } from './PersonalImport';
import { PERSONAL_NOTICE } from './personalNotice';
import './Personal.css';

export type PersonalView = 'home' | 'children' | 'record' | 'import';

interface PersonalProps {
    onBack: () => void;
}

/** 読み込み＋つながりの確定。変わったときだけ書き戻す（開いただけでは保存しない） */
function loadInitialData(): PersonalData {
    const loaded = loadPersonalData();
    const { data, changed } = refreshCardKeys(loaded, loadMyTeams());
    if (changed) savePersonalData(data);
    return data;
}

export function Personal({ onBack }: PersonalProps) {
    const [view, setView] = useState<PersonalView>('home');
    const [data, setData] = useState<PersonalData>(loadInitialData);
    const [teams] = useState(loadMyTeams);

    const toHome = useCallback(() => setView('home'), []);
    useBackHandler(view !== 'home', toHome);

    const handleChange = useCallback((next: PersonalData) => {
        setData(next);
        savePersonalData(next);
    }, []);

    if (view === 'children') {
        return (
            <main className="personal-container">
                <div className="personal-header">
                    <button className="btn btn-secondary" onClick={toHome}>← 戻る</button>
                    <h1>子どもの管理</h1>
                </div>
                <ChildManager data={data} teams={teams} onChange={handleChange} />
            </main>
        );
    }

    if (view === 'record') {
        return (
            <main className="personal-container">
                <div className="personal-header">
                    <button className="btn btn-secondary" onClick={toHome}>← 戻る</button>
                    <h1>記録を始める</h1>
                </div>
                <PersonalRecorder onDone={toHome} />
            </main>
        );
    }

    if (view === 'import') {
        return (
            <main className="personal-container">
                <div className="personal-header">
                    <button className="btn btn-secondary" onClick={toHome}>← 戻る</button>
                    <h1>チームの試合から取り込む</h1>
                </div>
                <PersonalImport onDone={toHome} />
            </main>
        );
    }

    return (
        <main className="personal-container">
            <div className="personal-header">
                <button className="btn btn-secondary" onClick={onBack}>← ホーム</button>
                <h1>👦 パーソナル</h1>
            </div>
            <div className="personal-menu">
                <button className="btn btn-primary btn-large" onClick={() => setView('record')}>
                    記録を始める
                </button>
                <button className="btn btn-secondary btn-large" onClick={() => setView('import')}>
                    チームの試合から取り込む
                </button>
                <button className="btn btn-secondary btn-large" onClick={() => setView('children')}>
                    子どもの管理
                </button>
            </div>
            <p className="personal-text text-muted">
                {PERSONAL_NOTICE}
            </p>
        </main>
    );
}
