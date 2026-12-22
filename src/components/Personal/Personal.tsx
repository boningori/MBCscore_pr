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
import { PersonalHome } from './PersonalHome';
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
    const [recording, setRecording] = useState(false);
    const [saveError, setSaveError] = useState('');

    // 画面を切り替えるたびに保存済みの最新を読み直す。ホーム（削除）・記録・取り込みは
    // それぞれ自分で保存するので、マウント時の写しのままだと選手の登録の保存で
    // 消した記録が戻ったり、新しい記録が消えたりする。読むだけで保存はしない
    const navigate = useCallback((next: PersonalView) => {
        setData(loadPersonalData());
        setRecording(false);
        setSaveError('');
        setView(next);
    }, []);
    const toHome = useCallback(() => navigate('home'), [navigate]);
    useBackHandler(view !== 'home', toHome);

    const handleChange = useCallback((next: PersonalData) => {
        // 保存できなかったら画面も変えない（見えているものと保存済みをずらさない）
        if (!savePersonalData(next)) {
            setSaveError('保存できませんでした。端末の空き容量などを確認して、もう一度お試しください');
            return;
        }
        setSaveError('');
        setData(next);
    }, []);

    if (view === 'children') {
        return (
            <main className="personal-container">
                <div className="personal-header">
                    <button className="btn btn-secondary" onClick={toHome}>← 戻る</button>
                    <h1>選手の登録</h1>
                </div>
                {saveError && <p className="personal-warn" role="alert">{saveError}</p>}
                <ChildManager data={data} teams={teams} onChange={handleChange} />
            </main>
        );
    }

    if (view === 'record') {
        return (
            <main className="personal-container">
                <div className="personal-header">
                    <button className="btn btn-secondary" onClick={toHome}>← 戻る</button>
                    <h1>{recording ? '記録中' : '記録を始める'}</h1>
                </div>
                <PersonalRecorder onDone={toHome} onRecordingChange={setRecording} />
            </main>
        );
    }

    if (view === 'import') {
        return (
            <main className="personal-container">
                <div className="personal-header">
                    <button className="btn btn-secondary" onClick={toHome}>← 戻る</button>
                    <h1>過去の試合結果から取り込む</h1>
                </div>
                <PersonalImport onDone={toHome} />
            </main>
        );
    }

    return (
        <main className="personal-container">
            <div className="personal-header">
                <button className="btn btn-secondary" onClick={onBack}>← ホーム</button>
                <h1>⛹️ パーソナル</h1>
            </div>
            <PersonalHome onNavigate={navigate} />
        </main>
    );
}
