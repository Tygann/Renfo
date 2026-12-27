export interface PublicScheduleFestival {
  id: string | number;
  dateBegin?: string;
  dateEnd?: string;
  timeBegin?: string;
  timeEnd?: string;
}
export interface PublicScheduleModel {
  pastLabel: string | null;
  incomplete: boolean;
  groups: {
    icon: string;
    title: string;
    dates: string | null;
    hours: string | null;
    exception: string | null;
    notes: string[];
    ticket: string | null;
  }[];
}
export function loadPublicScheduleModel(
  festival: PublicScheduleFestival,
): Promise<PublicScheduleModel | null>;
