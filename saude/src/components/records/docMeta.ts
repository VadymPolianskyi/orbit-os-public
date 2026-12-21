import { FlaskConical, ScanLine, FileText, Stethoscope, Syringe, File } from 'lucide-react';
import type { DocumentType } from '../../types';

export const DOC_ICON: Record<DocumentType, typeof File> = { lab: FlaskConical, imaging: ScanLine, prescription: FileText, report: Stethoscope, vaccine: Syringe, other: File };
export const DOC_TYPES: DocumentType[] = ['lab', 'imaging', 'prescription', 'report', 'vaccine', 'other'];
