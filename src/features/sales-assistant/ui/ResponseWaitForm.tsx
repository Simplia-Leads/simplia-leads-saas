import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface ResponseWaitFormProps {
    seconds: number;
    saving: boolean;
    onSave: (seconds: number) => Promise<void>;
}

export const ResponseWaitForm = ({ seconds, saving, onSave }: ResponseWaitFormProps) => {
    const [draft, setDraft] = useState(String(seconds));
    useEffect(() => setDraft(String(seconds)), [seconds]);
    const value = Number(draft);
    const valid = draft.trim() !== '' && Number.isInteger(value) && value >= 10 && value <= 180;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Tiempo para reunir los mensajes</CardTitle>
                <CardDescription>
                    El asistente espera un momento después de que el cliente escribe para responder una sola vez
                    si envía varios mensajes seguidos. Recomendamos 90 segundos. Este ajuste se aplica tanto
                    a citas como a reuniones.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
                    event.preventDefault();
                    if (valid && !saving) void onSave(value);
                }}>
                    <div className="space-y-2">
                        <Label htmlFor="assistant-response-wait">Espera antes de responder (segundos)</Label>
                        <Input
                            id="assistant-response-wait"
                            type="number"
                            min={10}
                            max={180}
                            step={1}
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            className="w-44"
                        />
                    </div>
                    <Button type="submit" disabled={!valid || saving || value === seconds}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar espera
                    </Button>
                </form>
                <p className="mt-2 text-xs text-muted-foreground">
                    Entre 10 y 180 segundos. Afecta los mensajes nuevos; las respuestas ya en espera siguen con su tiempo anterior.
                </p>
            </CardContent>
        </Card>
    );
};
