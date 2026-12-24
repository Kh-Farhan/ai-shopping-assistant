import { type Product } from '../../../scripts/lib/wands.ts'

export const getProductString = ({ product }: { product: Product }) => {
    const { name, classes, category_path, description } = product;
    const classes_str = classes.join(', ');
    const category_path_str = category_path.join(', ');
    const fields = [name, description, category_path_str, classes_str];
    const productString = fields.filter(Boolean).join(', ')
    return productString
}
export const DOC_VERSION = 'doc_v1'