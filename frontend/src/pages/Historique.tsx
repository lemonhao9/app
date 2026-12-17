import { useEffect, useState } from "react";
import { MapContainer, TileLayer, GeoJSON as GeoJsonLayer } from "react-leaflet";
import { apiFetch } from "@/services/http";
import { cancelIntervention } from "@/services/interventions";
import { useCompany } from "@/context/useCompany";
import { formatDuration } from "@/lib/format";

interface InterventionSummary {
    intervention_id: number;
    state: string;
    total_price: string | null;
    bike_brand: string | null;
    bike_model: string | null;
    name_fee: string;
    duration: number;
    day: string;
    start_at: string;
    ended_at: string;
    zone_id: number;
    zone_name: string;
    zone_color: string | null;
    geojson: GeoJSON.Feature;
    technician_name: string | null;
    address_name: string;
    city: string | null;
    latitude: number;
    longitude: number;
    cancel_deadline: string | null;
}

const STATE_LABELS: Record<string, string> = {
    'prochainement': 'À venir',
    'en cours': 'En cours',
    'terminée': 'Terminée',
    'annulée': 'Annulée',
};

function formatTime(time: string): string {
    return time.slice(0, 5);
}

function formatDay(day: string): string {
    return new Date(day).toLocaleDateString('fr-FR');
}

function formatDeadline(iso: string): string {
    const date = new Date(iso);
    const dayLabel = date.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
    const timeLabel = date.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
    return `${dayLabel} à ${timeLabel}`;
}

const PAGE_SIZE = 6;

export function Historique() {
    const [interventions, setInterventions] = useState<InterventionSummary[]>([]);
    const [sort, setSort] = useState<'asc' | 'desc'>('desc');
    const [offset, setOffset] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [now, setNow] = useState(() => Date.now());
    const [cancellingId, setCancellingId] = useState<number | null>(null);
    const [cancelErrors, setCancelErrors] = useState<Record<number, string>>({});
    const { company } = useCompany();

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30_000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        setLoading(true);
        setError(null);
        apiFetch(`/api/v1/interventions/me?sort=${sort}&limit=${PAGE_SIZE}&offset=0`)
            .then(res => { if (!res.ok) throw new Error(); return res.json(); })
            .then(data => {
                setInterventions(data.interventions);
                setHasMore(data.hasMore);
                setOffset(PAGE_SIZE);
            })
            .catch(() => setError('Impossible de charger votre historique.'))
            .finally(() => setLoading(false));
    }, [sort]);

    function loadMore() {
        apiFetch(`/api/v1/interventions/me?sort=${sort}&limit=${PAGE_SIZE}&offset=${offset}`)
            .then(res => { if (!res.ok) throw new Error(); return res.json(); })
            .then(data => {
                setInterventions(prev => [...prev, ...data.interventions]);
                setHasMore(data.hasMore);
                setOffset(prev => prev + PAGE_SIZE);
            })
            .catch(() => setError('Impossible de charger la suite.'));
    }

    function handleCancel(iv: InterventionSummary) {
        if (!window.confirm(`Annuler le rendez-vous du ${formatDay(iv.day)} à ${formatTime(iv.start_at)} ? Le créneau sera libéré et l'annulation est définitive.`)) return;
        setCancellingId(iv.intervention_id);
        setCancelErrors(prev => {
            const next = { ...prev };
            delete next[iv.intervention_id];
            return next;
        });
        cancelIntervention(iv.intervention_id)
            .then(({ intervention }) => {
                setInterventions(prev => prev.map(item => item.intervention_id === intervention.intervention_id
                    ? { ...item, state: intervention.state, cancel_deadline: null }
                    : item));
            })
            .catch((err: unknown) => {
                const message = err instanceof Error && err.message !== 'Erreur' ? err.message : "Impossible d'annuler ce rendez-vous. Réessayez.";
                setCancelErrors(prev => ({ ...prev, [iv.intervention_id]: message }));
            })
            .finally(() => setCancellingId(null));
    }

    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-black uppercase tracking-wide">Historique des rendez-vous</h1>
                <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as 'asc' | 'desc')}
                    className="border border-gray-300 rounded-md px-3 py-2 text-sm"
                >
                    <option value="desc">Date : plus récente à plus ancienne</option>
                    <option value="asc">Date : plus ancienne à plus récente</option>
                </select>
            </div>

            {loading && <p className="text-sm text-gray-500">Chargement...</p>}
            {error && <p className="text-sm text-red-600">{error}</p>}
            {!loading && !error && interventions.length === 0 && (
                <p className="text-sm text-gray-500">Aucun rendez-vous pour le moment.</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {interventions.map(iv => (
                    <div key={iv.intervention_id} className="border rounded-xl p-4 bg-white flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <p className="font-bold text-sm">Rendez-vous du {formatDay(iv.day)}</p>
                            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-700">{STATE_LABELS[iv.state] ?? iv.state}</span>
                        </div>
                        <p className="text-sm">Intervention pour <span className="font-semibold">{iv.bike_brand} {iv.bike_model}</span></p>
                        <p className="text-xs text-gray-600">{iv.name_fee} ({formatDuration(iv.duration)})</p>
                        <p className="text-xs text-gray-600">De {formatTime(iv.start_at)} à {formatTime(iv.ended_at)}</p>
                        {iv.technician_name && <p className="text-xs text-gray-600">Technicien : {iv.technician_name}</p>}
                        <p className="text-xs text-gray-600">{iv.address_name}{iv.city ? `, ${iv.city}` : ''} — Zone {iv.zone_name}</p>
                        {iv.state === 'prochainement' && iv.cancel_deadline && (
                            new Date(iv.cancel_deadline).getTime() > now ? (
                                <div className="flex flex-col gap-1">
                                    <p className="text-xs text-gray-500">Annulable en ligne jusqu'au {formatDeadline(iv.cancel_deadline)}</p>
                                    <button
                                        type="button"
                                        onClick={() => handleCancel(iv)}
                                        disabled={cancellingId === iv.intervention_id}
                                        className="self-start border border-red-600 text-red-600 rounded-md px-3 py-1 text-xs hover:bg-red-50 disabled:opacity-50"
                                    >
                                        {cancellingId === iv.intervention_id ? 'Annulation...' : 'Annuler le rendez-vous'}
                                    </button>
                                </div>
                            ) : (
                                <p className="text-xs text-gray-600">
                                    Annulation en ligne impossible à moins de 2 heures du rendez-vous : contactez-nous à{' '}
                                    <a href={`mailto:${company.email}`} className="underline">{company.email}</a>.
                                </p>
                            )
                        )}
                        {cancelErrors[iv.intervention_id] && <p className="text-xs text-red-600">{cancelErrors[iv.intervention_id]}</p>}
                        <div style={{ height: '150px' }}>
                            <MapContainer center={[iv.latitude, iv.longitude]} zoom={12} style={{ height: '100%' }} zoomControl={false} dragging={false} scrollWheelZoom={false}>
                                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                                <GeoJsonLayer key={iv.zone_id} data={iv.geojson} style={{ color: iv.zone_color ?? '#3388ff' }} />
                            </MapContainer>
                        </div>
                    </div>
                ))}
            </div>

            {hasMore && (
                <button
                    type="button"
                    onClick={loadMore}
                    className="self-center border rounded-md px-4 py-2 text-sm hover:bg-gray-50"
                >
                    Afficher plus
                </button>
            )}
        </div>
    );
}