import { Column, Entity, PrimaryColumn } from 'typeorm';

/** A single row (id 1) with the choices made on the admin page. */
@Entity()
export class Settings {
  @PrimaryColumn()
  id: number;

  @Column()
  gameSeconds: number;
}
