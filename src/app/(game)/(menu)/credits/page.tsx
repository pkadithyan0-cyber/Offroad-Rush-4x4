import type { Metadata } from 'next';
import { Screen } from '@/components/ui';
import { LICENCE, VEHICLE_CREDITS } from '@/shared/credits';
import { vehicleDef } from '@/shared/vehicles';

export const metadata: Metadata = { title: 'Credits | OFFROAD RUSH 4x4' };
const out = { target: '_blank', rel: 'noreferrer' };

export default function Credits() {
  return (
    <Screen title="Credits">
      <section className="panel">
        <h2>Vehicles</h2>
        <p>Made by artists on Sketchfab and shared under the <a href={LICENCE} {...out}>Creative Commons Attribution licence</a>. The models were changed for this game: made smaller, recoloured, and given moving wheels, a steering wheel and lamps. The game is not connected with any car maker.</p>
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">In the game</th><th scope="col">Original model</th><th scope="col">Artist</th></tr></thead>
          <tbody>{VEHICLE_CREDITS.map((c) => <tr key={c.id}><th scope="row">{vehicleDef(c.id).name}</th><td><a href={c.url} {...out}>{c.title}</a></td><td>{c.author}</td></tr>)}</tbody>
        </table></div>
      </section>
      <section className="panel">
        <h2>Drivers</h2>
        <p>From the <a href="https://github.com/microsoft/Microsoft-Rocketbox" {...out}>Microsoft Rocketbox avatar library</a>, MIT licence, copyright Microsoft Corporation.</p>
        <h2>Nature</h2>
        <p>Trees, plants, rocks, ground and skies from <a href="https://polyhaven.com" {...out}>Poly Haven</a>, free for everyone (CC0).</p>
      </section>
    </Screen>
  );
}
