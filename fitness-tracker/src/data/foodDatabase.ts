// i18n-ignore-file: built-in food catalog. A picked food's name and unit are copied into the
// stored food entry / recipe ingredient (FoodEntryForm, Recipes), so they are data, not UI text.
import type { FoodCategory } from '../types';
import { dominantCategory } from './foodCategories';

export interface FoodItem {
  id: string;
  name: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  unitName?: string;    // e.g. "egg", "slice", "piece"
  gramsPerUnit?: number;
  isLiquid?: boolean;   // show ml instead of g in quantity inputs
  category: FoodCategory; // dominant/primary category — always set, even for mixed dishes
  categoryBreakdown?: Partial<Record<FoodCategory, number>>; // mixed dishes — % of calories per category, sums to ~100
}

export const FOOD_DATABASE: FoodItem[] = [
  // ─── User's everyday foods ──────────────────────────────────────────────────
  { id: 'egg', name: 'Ovo cozido', caloriesPer100g: 155, proteinPer100g: 13, carbsPer100g: 1.1, fatPer100g: 11, unitName: 'ovo', gramsPerUnit: 50, category: 'protein' },
  { id: 'egg-fried', name: 'Ovo frito', caloriesPer100g: 196, proteinPer100g: 13, carbsPer100g: 0.8, fatPer100g: 15, unitName: 'ovo', gramsPerUnit: 50, category: 'protein' },
  { id: 'egg-scrambled', name: 'Ovo mexido', caloriesPer100g: 170, proteinPer100g: 12, carbsPer100g: 1.2, fatPer100g: 13, unitName: 'ovo', gramsPerUnit: 50, category: 'protein' },
  { id: 'egg-white', name: 'Clara de ovo', caloriesPer100g: 52, proteinPer100g: 11, carbsPer100g: 0.7, fatPer100g: 0.2, unitName: 'clara', gramsPerUnit: 30, category: 'protein' },
  { id: 'quail-egg', name: 'Ovos de codorniz', caloriesPer100g: 158, proteinPer100g: 13, carbsPer100g: 0.4, fatPer100g: 11, unitName: 'ovo', gramsPerUnit: 10, category: 'protein' },
  { id: 'bread-white', name: 'Pão branco', caloriesPer100g: 265, proteinPer100g: 9, carbsPer100g: 51, fatPer100g: 3, unitName: 'fatia', gramsPerUnit: 30, category: 'carb' },
  { id: 'bread-integral', name: 'Pão integral', caloriesPer100g: 247, proteinPer100g: 9, carbsPer100g: 45, fatPer100g: 3, unitName: 'fatia', gramsPerUnit: 25, category: 'carb' },
  { id: 'pao-frances', name: 'Pão francês', caloriesPer100g: 300, proteinPer100g: 9, carbsPer100g: 58, fatPer100g: 1.6, unitName: 'unid.', gramsPerUnit: 50, category: 'carb' },
  { id: 'tomato', name: 'Tomate', caloriesPer100g: 18, proteinPer100g: 0.9, carbsPer100g: 3.9, fatPer100g: 0.2, unitName: 'unid.', gramsPerUnit: 90, category: 'vegetable' },
  { id: 'cherry-tomato', name: 'Tomatinho cereja', caloriesPer100g: 18, proteinPer100g: 0.9, carbsPer100g: 3.9, fatPer100g: 0.2, unitName: 'unid.', gramsPerUnit: 15, category: 'vegetable' },
  { id: 'parmesan', name: 'Parmesan cheese', caloriesPer100g: 431, proteinPer100g: 38, carbsPer100g: 3.2, fatPer100g: 29, category: 'protein' },
  { id: 'chicken-breast', name: 'Frango (peito)', caloriesPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatPer100g: 3.6, category: 'protein' },
  { id: 'frango-desfiado', name: 'Frango desfiado', caloriesPer100g: 159, proteinPer100g: 30, carbsPer100g: 0, fatPer100g: 3.5, category: 'protein' },
  { id: 'cream-cheese', name: 'Cream cheese', caloriesPer100g: 342, proteinPer100g: 5.9, carbsPer100g: 4.1, fatPer100g: 34, category: 'fat' },
  { id: 'requeijao', name: 'Requeijão', caloriesPer100g: 257, proteinPer100g: 8, carbsPer100g: 3, fatPer100g: 23, category: 'fat' },
  { id: 'corn-masa', name: 'Corn masa (dough)', caloriesPer100g: 218, proteinPer100g: 5, carbsPer100g: 44, fatPer100g: 2, category: 'carb' },
  { id: 'corn-tortilla', name: 'Corn tortilla', caloriesPer100g: 218, proteinPer100g: 5.7, carbsPer100g: 45, fatPer100g: 2.4, unitName: 'tortilla', gramsPerUnit: 30, category: 'carb' },

  // ─── Lanches & sanduíches ───────────────────────────────────────────────────
  // Mixed dishes get a categoryBreakdown (% of calories) instead of a single
  // bucket — turkey+cheese (protein), bread (carb), mayo (fat), lettuce/tomato (vegetable).
  { id: 'sandwich-peru-defumado', name: 'Sanduíche Peru Defumado', caloriesPer100g: 233, proteinPer100g: 14, carbsPer100g: 13, fatPer100g: 14, unitName: 'sanduíche', gramsPerUnit: 225, category: 'protein', categoryBreakdown: { protein: 35, carb: 30, fat: 25, vegetable: 10 } },
  // Frango desfiado (protein) wrapped in a potato/dough-and-breadcrumb shell, deep-fried (carb + fat).
  { id: 'coxinha-frango', name: 'Coxinha de frango', caloriesPer100g: 265, proteinPer100g: 9, carbsPer100g: 26, fatPer100g: 14, unitName: 'unid.', gramsPerUnit: 90, category: 'carb', categoryBreakdown: { carb: 45, protein: 30, fat: 25 } },
  // Pão brioche (carb) + 150g blend Angus grelhado (protein) + muçarela gratinada (protein) + maionese da casa (fat).
  { id: 'hamburguer-angus-brioche', name: 'Hambúrguer (pão brioche, blend Angus 150g, muçarela gratinada, maionese da casa)', caloriesPer100g: 300, proteinPer100g: 18, carbsPer100g: 14, fatPer100g: 20, unitName: 'unid.', gramsPerUnit: 270, category: 'protein', categoryBreakdown: { protein: 57, carb: 31, fat: 12 } },
  // Simpler homemade version — plain bun + patty + ketchup, no brioche/gratin/house mayo.
  { id: 'hamburguer-caseiro-simples', name: 'Hambúrguer de casa (simples)', caloriesPer100g: 220, proteinPer100g: 19, carbsPer100g: 17, fatPer100g: 9, unitName: 'unid.', gramsPerUnit: 155, category: 'protein', categoryBreakdown: { protein: 36, fat: 35, carb: 29 } },
  // Massa (carb) recheada com frango desfiado e queijo (protein/fat), assada.
  { id: 'calzone-frango', name: 'Calzone de frango', caloriesPer100g: 260, proteinPer100g: 12, carbsPer100g: 28, fatPer100g: 10.5, unitName: 'unid.', gramsPerUnit: 220, category: 'carb', categoryBreakdown: { carb: 44, fat: 37, protein: 19 } },
  // Pão (carb) + 2 linguiças (fat-dominant) + queijo (protein/fat) — sem batata palha e sem milho.
  { id: 'cachorro-quente-linguica-queijo', name: 'Cachorro quente (2 linguiças, queijo, sem batata palha e milho)', caloriesPer100g: 290, proteinPer100g: 13, carbsPer100g: 12, fatPer100g: 21, unitName: 'unid.', gramsPerUnit: 235, category: 'fat', categoryBreakdown: { fat: 65, protein: 18, carb: 17 } },
  // Pão de forma (carb) grelhado na manteiga, recheado com presunto e queijo (protein/fat).
  { id: 'sanduiche-misto-quente', name: 'Sanduíche misto quente', caloriesPer100g: 270, proteinPer100g: 13, carbsPer100g: 26, fatPer100g: 13, unitName: 'unid.', gramsPerUnit: 120, category: 'carb', categoryBreakdown: { carb: 40, protein: 32, fat: 28 } },
  // Tortilla de trigo (carb) grelhada, recheada com queijo derretido (protein/fat) e bacon (fat).
  { id: 'quesadilha-bacon', name: 'Quesadilha com bacon', caloriesPer100g: 310, proteinPer100g: 14, carbsPer100g: 22, fatPer100g: 19, unitName: 'unid.', gramsPerUnit: 120, category: 'fat', categoryBreakdown: { fat: 55, carb: 28, protein: 17 } },

  // ─── Saladas mistas ─────────────────────────────────────────────────────────
  // Alface americana/roxa, rúcula, kale, cenoura, tomate cereja (vegetable) +
  // ovo, frango desfiado, parmesão (protein) + milho (carb) + molho Meldete (fat).
  { id: 'salada-insana', name: 'Salada Insana', caloriesPer100g: 120, proteinPer100g: 10, carbsPer100g: 8, fatPer100g: 6, unitName: 'porção', gramsPerUnit: 350, category: 'protein', categoryBreakdown: { protein: 45, vegetable: 30, carb: 10, fat: 15 } },
  // Repolho e cenoura ralados (vegetable) em maionese (fat) — o molho domina as calorias.
  { id: 'coleslaw', name: 'Coleslaw (salada de repolho com maionese)', caloriesPer100g: 160, proteinPer100g: 1, carbsPer100g: 9, fatPer100g: 13, unitName: 'porção', gramsPerUnit: 100, category: 'fat', categoryBreakdown: { fat: 70, vegetable: 25, carb: 5 } },

  // ─── Sopas & caldos ─────────────────────────────────────────────────────────
  // Mandioca (carb) + carne (protein), plus a small share of soup vegetables (onion, carrot).
  { id: 'caldo-mandioca-carne', name: 'Caldo de mandioca com carne', caloriesPer100g: 90, proteinPer100g: 7, carbsPer100g: 11, fatPer100g: 2.5, isLiquid: true, unitName: 'porção', gramsPerUnit: 300, category: 'carb', categoryBreakdown: { carb: 40, protein: 30, vegetable: 20, fat: 10 } },
  // Beterraba/repolho/cenoura (vegetable) + batata (carb) + carne (protein) + creme azedo/óleo refogado (fat).
  { id: 'borscht-ucraniano', name: 'Borscht ucraniano', caloriesPer100g: 65, proteinPer100g: 3.5, carbsPer100g: 8, fatPer100g: 2.5, isLiquid: true, unitName: 'porção', gramsPerUnit: 350, category: 'vegetable', categoryBreakdown: { vegetable: 45, carb: 25, protein: 20, fat: 10 } },

  // ─── Pratos principais ──────────────────────────────────────────────────────
  // Creamy risotto: arroz do risoto (carb) + abóbora (vegetable) + queijo/manteiga (fat).
  { id: 'risoto-abobora', name: 'Risoto com abóbora', caloriesPer100g: 160, proteinPer100g: 4, carbsPer100g: 23, fatPer100g: 5.5, unitName: 'porção', gramsPerUnit: 280, category: 'carb', categoryBreakdown: { carb: 55, vegetable: 20, fat: 20, protein: 5 } },
  // Fish stewed in coconut milk/dendê with tomato, onion and pepper (Brazilian moqueca).
  { id: 'moqueca-peixe', name: 'Moqueca de peixe', caloriesPer100g: 150, proteinPer100g: 13, carbsPer100g: 4, fatPer100g: 9.5, isLiquid: true, unitName: 'porção', gramsPerUnit: 350, category: 'protein', categoryBreakdown: { protein: 55, fat: 35, vegetable: 10 } },
  // Filé de tilápia (protein, ~95% do prato) com um toque de molho de tomate e verduras (~5%) e um fio de óleo do refogado (fat).
  { id: 'tilapia-molho-tomate-verduras', name: 'Tilápia em molho de tomate e verduras', caloriesPer100g: 105, proteinPer100g: 20, carbsPer100g: 1, fatPer100g: 2, unitName: 'porção', gramsPerUnit: 250, category: 'protein', categoryBreakdown: { protein: 80, fat: 17, vegetable: 3 } },
  // Alcatra grelhada/cozida (protein) servida com molho (tomate/vinho/óleo) — o molho acrescenta gordura e um pouco de carboidrato frente ao corte puro.
  { id: 'alcatra-ao-molho', name: 'Alcatra ao molho', caloriesPer100g: 200, proteinPer100g: 24, carbsPer100g: 3, fatPer100g: 10, unitName: 'porção', gramsPerUnit: 150, category: 'protein', categoryBreakdown: { protein: 49, fat: 43, carb: 8 } },
  // Ovo, farinha e legumes ralados (cenoura/abobrinha) fritos em disco — a fritura empurra a gordura acima da massa e do vegetal.
  { id: 'panqueca-bolinho-verduras', name: 'Panqueca/bolinho de verduras', caloriesPer100g: 195, proteinPer100g: 5, carbsPer100g: 16, fatPer100g: 12, unitName: 'unid.', gramsPerUnit: 60, category: 'fat', categoryBreakdown: { fat: 55, carb: 30, vegetable: 10, protein: 5 } },
  // Salmão grelhado (protein) + chutney de manga (fruta cozida com açúcar) + risotto de alho poró (arroz/queijo/manteiga).
  { id: 'salmao-com-chutney-manga', name: 'Salmão com chutney de manga e risotto de alho poró', caloriesPer100g: 175, proteinPer100g: 13.5, carbsPer100g: 11.5, fatPer100g: 8, unitName: 'porção', gramsPerUnit: 330, category: 'protein', categoryBreakdown: { protein: 59, carb: 33, sweet: 8 } },

  // ─── Proteins ───────────────────────────────────────────────────────────────
  { id: 'chicken-thigh', name: 'Coxa de frango', caloriesPer100g: 209, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 11, category: 'protein' },
  // Sobrecoxa (coxa+sobrecoxa unidas) assada com pele — mais gordurosa que a coxa isolada por ter a pele e mais massa muscular.
  { id: 'sobrecoxa-assada', name: 'Sobrecoxa assada', caloriesPer100g: 245, proteinPer100g: 25, carbsPer100g: 0, fatPer100g: 16, unitName: 'unid.', gramsPerUnit: 130, category: 'protein' },
  { id: 'beef-lean', name: 'Carne moída (magra)', caloriesPer100g: 215, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 12, category: 'protein' },
  // Carne moída pura (sem farinha/ovo/tempero extra), frita no azeite — só a fritura já empurra a gordura acima da carne crua.
  { id: 'bolinho-carne-moida', name: 'Bolinho de carne moída (frito no azeite)', caloriesPer100g: 240, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 15, unitName: 'unid.', gramsPerUnit: 25, category: 'fat', categoryBreakdown: { fat: 56, protein: 44 } },
  { id: 'beef-steak', name: 'Bife', caloriesPer100g: 250, proteinPer100g: 28, carbsPer100g: 0, fatPer100g: 15, category: 'protein' },
  // Bife grelhado com cebola refogada — a cebola/óleo do refogado soma um pouco de carboidrato e gordura frente ao corte puro.
  { id: 'carne-bovina-grelhada-acebolada', name: 'Carne bovina grelhada/acebolada', caloriesPer100g: 230, proteinPer100g: 25, carbsPer100g: 3, fatPer100g: 13, unitName: 'porção', gramsPerUnit: 150, category: 'protein', categoryBreakdown: { protein: 47, fat: 46, vegetable: 7 } },
  { id: 'costela-boi', name: 'Costela de boi', caloriesPer100g: 292, proteinPer100g: 24, carbsPer100g: 0, fatPer100g: 22, category: 'protein' },
  { id: 'carne-cozida', name: 'Carne cozida', caloriesPer100g: 220, proteinPer100g: 27, carbsPer100g: 0, fatPer100g: 12, category: 'protein' },
  { id: 'carne-panela', name: 'Carne de panela', caloriesPer100g: 210, proteinPer100g: 26, carbsPer100g: 1, fatPer100g: 11, category: 'protein' },
  { id: 'picanha', name: 'Picanha', caloriesPer100g: 255, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 17, category: 'protein' },
  { id: 'alcatra', name: 'Alcatra', caloriesPer100g: 219, proteinPer100g: 27, carbsPer100g: 0, fatPer100g: 12, category: 'protein' },
  { id: 'maminha', name: 'Maminha', caloriesPer100g: 223, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 13, category: 'protein' },
  { id: 'fraldinha', name: 'Fraldinha', caloriesPer100g: 207, proteinPer100g: 27, carbsPer100g: 0, fatPer100g: 11, category: 'protein' },
  { id: 'file-mignon', name: 'Filé mignon', caloriesPer100g: 225, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 13, category: 'protein' },
  { id: 'entrecote', name: 'Entrecôte', caloriesPer100g: 250, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 17, category: 'protein' },
  { id: 'pork-chop', name: 'Costeleta de porco', caloriesPer100g: 231, proteinPer100g: 25, carbsPer100g: 0, fatPer100g: 14, category: 'protein' },
  { id: 'salmon', name: 'Salmão', caloriesPer100g: 208, proteinPer100g: 20, carbsPer100g: 0, fatPer100g: 13, category: 'protein' },
  { id: 'salmao-grelhado', name: 'Salmão grelhado', caloriesPer100g: 190, proteinPer100g: 22, carbsPer100g: 0, fatPer100g: 11, category: 'protein' },
  { id: 'tilapia', name: 'Tilápia', caloriesPer100g: 96, proteinPer100g: 20, carbsPer100g: 0, fatPer100g: 2, category: 'protein' },
  { id: 'file-tilapia-cozido', name: 'Filé de tilápia cozido', caloriesPer100g: 105, proteinPer100g: 21, carbsPer100g: 0, fatPer100g: 1.5, category: 'protein' },
  { id: 'file-peixe-grelhado', name: 'Filé de peixe grelhado', caloriesPer100g: 130, proteinPer100g: 22, carbsPer100g: 0, fatPer100g: 4.5, category: 'protein' },
  { id: 'tuna-canned', name: 'Atum (em água)', caloriesPer100g: 116, proteinPer100g: 26, carbsPer100g: 0, fatPer100g: 1, category: 'protein' },
  { id: 'shrimp', name: 'Camarão', caloriesPer100g: 99, proteinPer100g: 24, carbsPer100g: 0.2, fatPer100g: 0.3, category: 'protein' },
  // Breaded and fried — frying oil now dominates calories over the shrimp itself.
  { id: 'camarao-empanado', name: 'Camarão empanado', caloriesPer100g: 240, proteinPer100g: 11, carbsPer100g: 19, fatPer100g: 13, category: 'fat', categoryBreakdown: { fat: 49, carb: 32, protein: 19 } },
  { id: 'whey-protein', name: 'Whey protein', caloriesPer100g: 400, proteinPer100g: 80, carbsPer100g: 8, fatPer100g: 4, category: 'protein' },
  { id: 'presunto', name: 'Presunto', caloriesPer100g: 145, proteinPer100g: 21, carbsPer100g: 1.5, fatPer100g: 5, unitName: 'fatia', gramsPerUnit: 15, category: 'protein' },

  // ─── Dairy ──────────────────────────────────────────────────────────────────
  { id: 'whole-milk', name: 'Leite integral', caloriesPer100g: 61, proteinPer100g: 3.2, carbsPer100g: 4.8, fatPer100g: 3.3, isLiquid: true, category: 'protein' },
  { id: 'greek-yogurt', name: 'Iogurte grego', caloriesPer100g: 97, proteinPer100g: 9, carbsPer100g: 3.6, fatPer100g: 5, category: 'protein' },
  { id: 'kefir', name: 'Kefir', caloriesPer100g: 64, proteinPer100g: 3.3, carbsPer100g: 4.5, fatPer100g: 3.3, isLiquid: true, category: 'protein' },
  { id: 'cheddar', name: 'Queijo cheddar', caloriesPer100g: 403, proteinPer100g: 25, carbsPer100g: 1.3, fatPer100g: 33, category: 'protein' },
  { id: 'mozzarella', name: 'Queijo muçarela', caloriesPer100g: 280, proteinPer100g: 22, carbsPer100g: 2.2, fatPer100g: 22, unitName: 'fatia', gramsPerUnit: 20, category: 'protein' },
  { id: 'gorgonzola', name: 'Queijo gorgonzola', caloriesPer100g: 353, proteinPer100g: 21, carbsPer100g: 2.3, fatPer100g: 29, category: 'protein' },
  { id: 'queijo-grelhado', name: 'Queijo grelhado', caloriesPer100g: 290, proteinPer100g: 21, carbsPer100g: 1, fatPer100g: 22, category: 'protein' },
  { id: 'butter', name: 'Manteiga', caloriesPer100g: 717, proteinPer100g: 0.9, carbsPer100g: 0.1, fatPer100g: 81, category: 'fat' },
  { id: 'queijos-manteiga-creme-risoto', name: 'Queijos, manteiga e creme do risoto', caloriesPer100g: 480, proteinPer100g: 12, carbsPer100g: 2, fatPer100g: 46, category: 'fat' },

  // ─── Carbs & grains ─────────────────────────────────────────────────────────
  { id: 'white-rice', name: 'Arroz branco (cozido)', caloriesPer100g: 130, proteinPer100g: 2.7, carbsPer100g: 28, fatPer100g: 0.3, category: 'carb' },
  { id: 'brown-rice', name: 'Arroz integral (cozido)', caloriesPer100g: 112, proteinPer100g: 2.6, carbsPer100g: 24, fatPer100g: 0.9, category: 'carb' },
  { id: 'arroz-risoto-cozido', name: 'Arroz do risoto (cozido)', caloriesPer100g: 130, proteinPer100g: 2.7, carbsPer100g: 28, fatPer100g: 1.5, category: 'carb' },
  { id: 'pasta-cooked', name: 'Massa (cozida)', caloriesPer100g: 158, proteinPer100g: 5.8, carbsPer100g: 31, fatPer100g: 0.9, category: 'massa' },
  { id: 'espaguete-cozido', name: 'Espaguete cozido', caloriesPer100g: 158, proteinPer100g: 5.8, carbsPer100g: 31, fatPer100g: 0.9, category: 'massa' },
  { id: 'barilla-mezze-penne', name: 'Mezze Penne Tricolore Barilla n.170', caloriesPer100g: 356, proteinPer100g: 12, carbsPer100g: 71, fatPer100g: 1.5, category: 'massa' },
  { id: 'oats', name: 'Aveia (flocos)', caloriesPer100g: 389, proteinPer100g: 17, carbsPer100g: 66, fatPer100g: 7, category: 'carb' },
  { id: 'sweet-potato', name: 'Batata doce (cozida)', caloriesPer100g: 86, proteinPer100g: 1.6, carbsPer100g: 20, fatPer100g: 0.1, category: 'carb' },
  { id: 'potato', name: 'Batata (cozida)', caloriesPer100g: 87, proteinPer100g: 1.9, carbsPer100g: 20, fatPer100g: 0.1, category: 'carb' },
  { id: 'batata-rustica', name: 'Batata rústica', caloriesPer100g: 155, proteinPer100g: 2, carbsPer100g: 22, fatPer100g: 6, category: 'carb' },
  { id: 'pure-banana-terra', name: 'Purê de banana-da-terra', caloriesPer100g: 135, proteinPer100g: 1.4, carbsPer100g: 28, fatPer100g: 3, category: 'carb' },
  { id: 'farofa', name: 'Farofa', caloriesPer100g: 435, proteinPer100g: 2, carbsPer100g: 60, fatPer100g: 20, category: 'carb' },
  { id: 'feijao', name: 'Feijão (cozido)', caloriesPer100g: 76, proteinPer100g: 4.8, carbsPer100g: 14, fatPer100g: 0.5, category: 'carb' },
  { id: 'milho', name: 'Milho', caloriesPer100g: 96, proteinPer100g: 3.4, carbsPer100g: 21, fatPer100g: 1.5, category: 'carb' },
  // Arroz branco refogado com legumes picados (cenoura, ervilha, milho) — carboidrato ainda domina, com uma fatia de vegetal e a gordura do refogado.
  { id: 'arroz-com-legumes', name: 'Arroz com legumes', caloriesPer100g: 140, proteinPer100g: 3, carbsPer100g: 26, fatPer100g: 2.5, category: 'carb', categoryBreakdown: { carb: 75, vegetable: 15, fat: 10 } },

  // ─── Vegetables ─────────────────────────────────────────────────────────────
  { id: 'broccoli', name: 'Brócolis', caloriesPer100g: 34, proteinPer100g: 2.8, carbsPer100g: 7, fatPer100g: 0.4, category: 'vegetable' },
  { id: 'spinach', name: 'Espinafre', caloriesPer100g: 23, proteinPer100g: 2.9, carbsPer100g: 3.6, fatPer100g: 0.4, category: 'vegetable' },
  { id: 'lettuce', name: 'Alface', caloriesPer100g: 15, proteinPer100g: 1.4, carbsPer100g: 2.9, fatPer100g: 0.2, category: 'vegetable' },
  { id: 'folhas-salada', name: 'Folhas de salada', caloriesPer100g: 15, proteinPer100g: 1.4, carbsPer100g: 2.9, fatPer100g: 0.2, category: 'vegetable' },
  { id: 'onion', name: 'Cebola', caloriesPer100g: 40, proteinPer100g: 1.1, carbsPer100g: 9.3, fatPer100g: 0.1, category: 'vegetable' },
  { id: 'garlic', name: 'Alho', caloriesPer100g: 149, proteinPer100g: 6.4, carbsPer100g: 33, fatPer100g: 0.5, category: 'vegetable' },
  { id: 'bell-pepper', name: 'Pimentão', caloriesPer100g: 31, proteinPer100g: 1, carbsPer100g: 6, fatPer100g: 0.3, category: 'vegetable' },
  { id: 'cucumber', name: 'Pepino', caloriesPer100g: 16, proteinPer100g: 0.7, carbsPer100g: 3.6, fatPer100g: 0.1, category: 'vegetable' },
  { id: 'beterraba', name: 'Beterraba', caloriesPer100g: 43, proteinPer100g: 1.6, carbsPer100g: 10, fatPer100g: 0.2, category: 'vegetable' },
  { id: 'cenoura', name: 'Cenoura', caloriesPer100g: 41, proteinPer100g: 0.9, carbsPer100g: 10, fatPer100g: 0.2, category: 'vegetable' },
  { id: 'abobrinha', name: 'Abobrinha', caloriesPer100g: 17, proteinPer100g: 1.2, carbsPer100g: 3.1, fatPer100g: 0.3, category: 'vegetable' },
  { id: 'abobrinha-refogada', name: 'Fitas de abobrinha refogada', caloriesPer100g: 55, proteinPer100g: 1.2, carbsPer100g: 3, fatPer100g: 4, category: 'vegetable' },
  { id: 'palmito', name: 'Palmito em conserva', caloriesPer100g: 26, proteinPer100g: 2.4, carbsPer100g: 3.7, fatPer100g: 0.5, category: 'vegetable' },
  { id: 'berinjela', name: 'Berinjela', caloriesPer100g: 25, proteinPer100g: 1, carbsPer100g: 6, fatPer100g: 0.2, category: 'vegetable' },
  { id: 'couve', name: 'Couve', caloriesPer100g: 49, proteinPer100g: 3.3, carbsPer100g: 8.8, fatPer100g: 0.9, category: 'vegetable' },
  { id: 'champignon', name: 'Champignon (cogumelo)', caloriesPer100g: 22, proteinPer100g: 3.1, carbsPer100g: 3.3, fatPer100g: 0.3, category: 'vegetable' },
  { id: 'pepino-conserva', name: 'Pepino em conserva (pickled cucumbers)', caloriesPer100g: 11, proteinPer100g: 0.3, carbsPer100g: 2.3, fatPer100g: 0.2, unitName: 'unid.', gramsPerUnit: 35, category: 'vegetable' },
  { id: 'picles', name: 'Picles', caloriesPer100g: 11, proteinPer100g: 0.3, carbsPer100g: 2.3, fatPer100g: 0.2, unitName: 'unid.', gramsPerUnit: 20, category: 'vegetable' },

  // ─── Doces & sobremesas ──────────────────────────────────────────────────────
  { id: 'bolo-chocolate', name: 'Bolo de chocolate com creme', caloriesPer100g: 390, proteinPer100g: 4.5, carbsPer100g: 57, fatPer100g: 17, unitName: 'fatia', gramsPerUnit: 80, category: 'sweet' },
  { id: 'bolo-milho', name: 'Bolo de milho', caloriesPer100g: 300, proteinPer100g: 4.5, carbsPer100g: 52, fatPer100g: 9, unitName: 'fatia', gramsPerUnit: 70, category: 'sweet' },
  // Bananada/bananinha: doce de banana em barra (banana + açúcar, quase sem gordura/proteína) — estimativa típica, ~30g por barra.
  { id: 'barra-bananinha', name: 'Barra de bananinha', caloriesPer100g: 285, proteinPer100g: 1.5, carbsPer100g: 70, fatPer100g: 0.5, unitName: 'barra', gramsPerUnit: 30, category: 'sweet' },
  // Estimate scaled to a ~22g bar (~87 kcal) — typical Nutry cereal-bar composition, not a scraped label.
  { id: 'nutry-barra-cereal-morango-chocolate', name: 'Nutry barra de cereal morango com chocolate', caloriesPer100g: 395, proteinPer100g: 4, carbsPer100g: 68, fatPer100g: 11.5, unitName: 'barra', gramsPerUnit: 22, category: 'sweet' },

  // ─── Fruits ─────────────────────────────────────────────────────────────────
  { id: 'banana', name: 'Banana', caloriesPer100g: 89, proteinPer100g: 1.1, carbsPer100g: 23, fatPer100g: 0.3, unitName: 'unid.', gramsPerUnit: 120, category: 'fruit' },
  { id: 'apple', name: 'Maçã', caloriesPer100g: 52, proteinPer100g: 0.3, carbsPer100g: 14, fatPer100g: 0.2, unitName: 'unid.', gramsPerUnit: 150, category: 'fruit' },
  { id: 'avocado', name: 'Abacate', caloriesPer100g: 160, proteinPer100g: 2, carbsPer100g: 9, fatPer100g: 15, unitName: 'unid.', gramsPerUnit: 150, category: 'fruit' },
  { id: 'strawberry', name: 'Morango', caloriesPer100g: 32, proteinPer100g: 0.7, carbsPer100g: 7.7, fatPer100g: 0.3, unitName: 'unid.', gramsPerUnit: 12, category: 'fruit' },
  { id: 'kiwi', name: 'Kiwi', caloriesPer100g: 61, proteinPer100g: 1.1, carbsPer100g: 15, fatPer100g: 0.5, unitName: 'unid.', gramsPerUnit: 75, category: 'fruit' },
  { id: 'laranja', name: 'Laranja', caloriesPer100g: 47, proteinPer100g: 0.9, carbsPer100g: 12, fatPer100g: 0.1, unitName: 'unid.', gramsPerUnit: 130, category: 'fruit' },
  { id: 'tangerina', name: 'Tangerina (mexirica)', caloriesPer100g: 53, proteinPer100g: 0.8, carbsPer100g: 13, fatPer100g: 0.3, unitName: 'unid.', gramsPerUnit: 80, category: 'fruit' },
  { id: 'uva', name: 'Uva', caloriesPer100g: 69, proteinPer100g: 0.7, carbsPer100g: 18, fatPer100g: 0.2, category: 'fruit' },
  { id: 'manga', name: 'Manga', caloriesPer100g: 60, proteinPer100g: 0.8, carbsPer100g: 15, fatPer100g: 0.4, unitName: 'unid.', gramsPerUnit: 200, category: 'fruit' },
  { id: 'abacaxi', name: 'Abacaxi', caloriesPer100g: 50, proteinPer100g: 0.5, carbsPer100g: 13, fatPer100g: 0.1, unitName: 'fatia', gramsPerUnit: 80, category: 'fruit' },
  { id: 'melancia', name: 'Melancia', caloriesPer100g: 30, proteinPer100g: 0.6, carbsPer100g: 8, fatPer100g: 0.2, unitName: 'fatia', gramsPerUnit: 280, category: 'fruit' },
  { id: 'mamao', name: 'Mamão', caloriesPer100g: 43, proteinPer100g: 0.5, carbsPer100g: 11, fatPer100g: 0.3, unitName: 'fatia', gramsPerUnit: 150, category: 'fruit' },
  { id: 'ameixa', name: 'Ameixa', caloriesPer100g: 46, proteinPer100g: 0.7, carbsPer100g: 11.4, fatPer100g: 0.3, unitName: 'unid.', gramsPerUnit: 65, category: 'fruit' },
  { id: 'acai', name: 'Açaí (polpa)', caloriesPer100g: 90, proteinPer100g: 1, carbsPer100g: 10, fatPer100g: 5, unitName: 'porção', gramsPerUnit: 200, category: 'fruit' },

  // ─── Suplementos ────────────────────────────────────────────────────────────
  { id: 'creatina', name: 'Creatina (monoidratada)', caloriesPer100g: 0, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 0, unitName: 'dose', gramsPerUnit: 5, category: 'other' },
  { id: 'omega3', name: 'Ômega-3 (EPA+DHA)', caloriesPer100g: 900, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 100, unitName: 'cápsula', gramsPerUnit: 1.4, category: 'other' },
  { id: 'whey-protein-scoop', name: 'Whey protein (dose 30g)', caloriesPer100g: 400, proteinPer100g: 67, carbsPer100g: 17, fatPer100g: 7, unitName: 'dose', gramsPerUnit: 30, category: 'protein' },
  // Real label values (per 100ml), not an estimate — whey + caseína, zero açúcar adicionado.
  { id: 'yopro-recovery-boost-chocolate', name: 'YoPRO Recovery Boost Chocolate', caloriesPer100g: 68, proteinPer100g: 9.2, carbsPer100g: 5.2, fatPer100g: 1.08, isLiquid: true, unitName: 'garrafa', gramsPerUnit: 250, category: 'protein' },
  // Estimate scaled to a ~45g bar with 19g protein (per user) — typical whey protein-bar composition, not a scraped label.
  { id: 'protobar-nutrata-creme-avela', name: 'Protobar Nutrata Creme de Avelã (whey, 19g proteína)', caloriesPer100g: 420, proteinPer100g: 42, carbsPer100g: 33, fatPer100g: 18, unitName: 'barra', gramsPerUnit: 45, category: 'protein', categoryBreakdown: { protein: 36, fat: 35, carb: 29 } },


  // ─── Seeds ──────────────────────────────────────────────────────────────────
  { id: 'chia', name: 'Chia (sementes)', caloriesPer100g: 486, proteinPer100g: 17, carbsPer100g: 42, fatPer100g: 31, category: 'fat' },

  // ─── Fats & oils ────────────────────────────────────────────────────────────
  { id: 'oliva', name: 'Oliva (azeitona)', caloriesPer100g: 115, proteinPer100g: 0.8, carbsPer100g: 6, fatPer100g: 11, unitName: 'unid.', gramsPerUnit: 4, category: 'fat' },
  { id: 'azeitonas', name: 'Azeitonas', caloriesPer100g: 115, proteinPer100g: 0.8, carbsPer100g: 6, fatPer100g: 11, unitName: 'porção', gramsPerUnit: 30, category: 'fat' },
  { id: 'olive-oil', name: 'Azeite de oliva', caloriesPer100g: 884, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 100, isLiquid: true, category: 'fat' },
  { id: 'coconut-oil', name: 'Óleo de coco', caloriesPer100g: 862, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 100, isLiquid: true, category: 'fat' },
  { id: 'almonds', name: 'Amêndoas', caloriesPer100g: 579, proteinPer100g: 21, carbsPer100g: 22, fatPer100g: 50, category: 'fat' },
  { id: 'amendoas-laminadas', name: 'Amêndoas laminadas', caloriesPer100g: 579, proteinPer100g: 21, carbsPer100g: 22, fatPer100g: 50, category: 'fat' },
  { id: 'peanut-butter', name: 'Pasta de amendoim', caloriesPer100g: 588, proteinPer100g: 25, carbsPer100g: 20, fatPer100g: 50, category: 'fat' },
  { id: 'crosta-pistache', name: 'Crosta de pistache', caloriesPer100g: 545, proteinPer100g: 20, carbsPer100g: 27, fatPer100g: 44, category: 'fat' },
  { id: 'pistache-natural', name: 'Pistache natural', caloriesPer100g: 560, proteinPer100g: 20, carbsPer100g: 28, fatPer100g: 45, category: 'fat' },

  // ─── Condimentos & molhos ────────────────────────────────────────────────────
  { id: 'vinagrete-uva-verde', name: 'Vinagrete de uva verde', caloriesPer100g: 200, proteinPer100g: 0.4, carbsPer100g: 9, fatPer100g: 18, category: 'fat' },
  { id: 'molho-ervas-verde', name: 'Molho de ervas (verde)', caloriesPer100g: 350, proteinPer100g: 1, carbsPer100g: 4, fatPer100g: 36, category: 'fat' },
  // Sugar/tomato-based, not oil-based like the vinaigrettes above — carbs dominate calories.
  { id: 'molho-barbecue', name: 'Molho barbecue', caloriesPer100g: 172, proteinPer100g: 1, carbsPer100g: 40, fatPer100g: 0.5, category: 'sweet' },

  // ─── Aperitivos & petiscos ────────────────────────────────────────────────────
  // Mostly mashed avocado (fat) + onion/tomato/cilantro (vegetable), minimal carb.
  { id: 'guacamole', name: 'Guacamole', caloriesPer100g: 150, proteinPer100g: 2, carbsPer100g: 8, fatPer100g: 13, unitName: 'porção', gramsPerUnit: 50, category: 'fat', categoryBreakdown: { fat: 78, vegetable: 17, carb: 5 } },
  // Grão-de-bico (carb) + tahine/azeite (fat), plus a smaller protein share.
  { id: 'humus', name: 'Húmus', caloriesPer100g: 166, proteinPer100g: 8, carbsPer100g: 14, fatPer100g: 10, unitName: 'porção', gramsPerUnit: 50, category: 'fat', categoryBreakdown: { fat: 51, carb: 31, protein: 18 } },
  // Fried corn tortilla chips — carb from the corn, fat from frying oil.
  { id: 'nachos', name: 'Nachos (tortilla chips)', caloriesPer100g: 490, proteinPer100g: 7, carbsPer100g: 61, fatPer100g: 25, category: 'carb', categoryBreakdown: { carb: 49, fat: 45, protein: 6 } },
  // Massa (carb) + molho de tomate (vegetable) + muçarela (protein/fat).
  { id: 'pizza-margherita', name: 'Pizza margherita', caloriesPer100g: 260, proteinPer100g: 11, carbsPer100g: 30, fatPer100g: 10, unitName: 'fatia', gramsPerUnit: 110, category: 'carb', categoryBreakdown: { carb: 45, protein: 30, fat: 25 } },
  // Massa frita (carb) recheada com muçarela e molho de tomate (protein/vegetable) —
  // a fritura empurra o teor de gordura acima do de uma pizza assada normal.
  { id: 'pastel-pizza-grande', name: 'Pastel de pizza (grande, ~20x10cm)', caloriesPer100g: 320, proteinPer100g: 9, carbsPer100g: 32, fatPer100g: 17, unitName: 'unid.', gramsPerUnit: 200, category: 'fat', categoryBreakdown: { fat: 49, carb: 40, protein: 11 } },
  // Polvilho/tapioca (carb) + queijo e óleo (fat) — clássico pão de queijo mineiro.
  { id: 'pao-de-queijo', name: 'Pão de queijo', caloriesPer100g: 364, proteinPer100g: 7, carbsPer100g: 34, fatPer100g: 21, unitName: 'unid.', gramsPerUnit: 35, category: 'fat', categoryBreakdown: { fat: 53, carb: 39, protein: 8 } },

  // ─── Álcool ─────────────────────────────────────────────────────────────────
  { id: 'cabernet-sauvignon', name: 'Vinho Cabernet Sauvignon', caloriesPer100g: 85, proteinPer100g: 0.1, carbsPer100g: 2.6, fatPer100g: 0, isLiquid: true, unitName: 'taça', gramsPerUnit: 150, category: 'other' },
  { id: 'vinho-branco', name: 'Vinho branco', caloriesPer100g: 82, proteinPer100g: 0.1, carbsPer100g: 2.6, fatPer100g: 0, isLiquid: true, unitName: 'taça', gramsPerUnit: 150, category: 'other' },
  { id: 'cerveja', name: 'Cerveja', caloriesPer100g: 43, proteinPer100g: 0.5, carbsPer100g: 3.6, fatPer100g: 0, isLiquid: true, unitName: 'lata', gramsPerUnit: 350, category: 'other' },
];

import type { Recipe, RecipeIngredient } from '../types';

export function calcRecipeTotals(ingredients: RecipeIngredient[]) {
  let calories = 0, protein = 0, carbs = 0, fat = 0, grams = 0;
  for (const ing of ingredients) {
    const f = ing.grams / 100;
    calories += ing.caloriesPer100g * f;
    protein  += ing.proteinPer100g  * f;
    carbs    += ing.carbsPer100g    * f;
    fat      += ing.fatPer100g      * f;
    grams    += ing.grams;
  }
  return {
    calories: Math.round(calories),
    protein:  Math.round(protein  * 10) / 10,
    carbs:    Math.round(carbs    * 10) / 10,
    fat:      Math.round(fat      * 10) / 10,
    grams,
  };
}

// Weights each ingredient's own category (or breakdown) by its share of the
// recipe's total grams, so a recipe's plate composition reflects what's actually in it.
function categoryBreakdownFromIngredients(ingredients: RecipeIngredient[]): Partial<Record<FoodCategory, number>> {
  const totalGrams = ingredients.reduce((s, i) => s + i.grams, 0);
  if (totalGrams <= 0) return { other: 100 };

  const acc: Partial<Record<FoodCategory, number>> = {};
  for (const ing of ingredients) {
    const food = FOOD_DATABASE.find((f) => f.id === ing.foodId);
    const weight = (ing.grams / totalGrams) * 100;
    if (food?.categoryBreakdown) {
      for (const cat of Object.keys(food.categoryBreakdown) as FoodCategory[]) {
        const pct = food.categoryBreakdown[cat] ?? 0;
        acc[cat] = (acc[cat] ?? 0) + pct * (weight / 100);
      }
    } else {
      const cat = food?.category ?? 'other';
      acc[cat] = (acc[cat] ?? 0) + weight;
    }
  }

  // Round to whole percentages, then dump any rounding drift onto the largest share.
  const rounded: Partial<Record<FoodCategory, number>> = {};
  let sum = 0;
  let maxCat: FoodCategory | null = null;
  let maxVal = -1;
  for (const cat of Object.keys(acc) as FoodCategory[]) {
    const val = acc[cat] ?? 0;
    const r = Math.round(val);
    if (r > 0) rounded[cat] = r;
    sum += r;
    if (val > maxVal) { maxVal = val; maxCat = cat; }
  }
  if (maxCat && sum !== 100) rounded[maxCat] = (rounded[maxCat] ?? 0) + (100 - sum);
  return rounded;
}

export function recipeToFoodItem(recipe: Recipe): FoodItem {
  const totals = calcRecipeTotals(recipe.ingredients);
  const f = totals.grams > 0 ? 100 / totals.grams : 0;
  const categoryBreakdown = categoryBreakdownFromIngredients(recipe.ingredients);
  return {
    id: `recipe-${recipe.id}`,
    name: recipe.name,
    caloriesPer100g: Math.round(totals.calories * f),
    proteinPer100g:  Math.round(totals.protein  * f * 10) / 10,
    carbsPer100g:    Math.round(totals.carbs     * f * 10) / 10,
    fatPer100g:      Math.round(totals.fat       * f * 10) / 10,
    unitName:    recipe.servingName || 'porção',
    gramsPerUnit: totals.grams,
    category: dominantCategory(categoryBreakdown),
    categoryBreakdown,
  };
}

export function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

const QUERY_FILLER = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'e', 'a', 'o', 'em', 'no', 'na', 'of', 'with', 'and']);

/**
 * How well `name` matches `query` — 0 means no match. Every query word must
 * appear in the name, in any order ("frango peito" finds "Peito de frango"),
 * and names that start with the query / whose words start with the query
 * words rank above plain substring hits. Accent- and case-insensitive.
 */
export function foodMatchScore(name: string, query: string): number {
  const q = normalize(query);
  if (!q) return 0;
  const n = normalize(name);
  const words = n.split(/[^a-z0-9]+/).filter(Boolean);
  const allTerms = q.split(/[^a-z0-9]+/).filter(Boolean);
  // Filler words ("peito de frango") don't have to appear — the catalog often
  // words it "Frango (peito)". Kept if the query is nothing but filler.
  const meaningful = allTerms.filter((t) => !QUERY_FILLER.has(t));
  const terms = meaningful.length > 0 ? meaningful : allTerms;
  if (terms.length === 0) return 0;
  let score = 0;
  for (const t of terms) {
    if (words.some((w) => w.startsWith(t))) score += 2;
    else if (n.includes(t)) score += 1;
    else return 0;
  }
  if (n.startsWith(q)) score += 3;
  return score;
}

export function searchFoods(query: string, limit = 8): FoodItem[] {
  if (!query.trim()) return [];
  return FOOD_DATABASE.map((f) => ({ f, score: foodMatchScore(f.name, query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.f.name.length - b.f.name.length)
    .slice(0, limit)
    .map((x) => x.f);
}

export function calcNutrition(food: FoodItem, grams: number) {
  const factor = grams / 100;
  return {
    calories: Math.round(food.caloriesPer100g * factor),
    protein: Math.round(food.proteinPer100g * factor * 10) / 10,
    carbs: Math.round(food.carbsPer100g * factor * 10) / 10,
    fat: Math.round(food.fatPer100g * factor * 10) / 10,
  };
}
